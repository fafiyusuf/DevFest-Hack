import { Prisma } from "@prisma/client";
import { channelName, prisma, publicProduct } from "../db.js";
import { toVector } from "./indexing.js";
import { search } from "./voyage.js";

export type CatalogueProduct = Prisma.ProductGetPayload<{ select: typeof publicProduct }>;

export type Needs = {
  category: string | null;
  brand: string | null;
  minPriceEtb: number | null;
  maxPriceEtb: number | null;
  minRamGb: number | null;
  minStorageGb: number | null;
  condition: string | null;
  keywords: string[];
  /** Puts the lowest price first among the listings that fit. */
  cheapestFirst?: boolean;
};

/** The shopper's words, plus an English version that also finds English listings. */
export type Query = { original: string; english: string };
export type Filters = Omit<Needs, "keywords" | "cheapestFirst"> & { shopId?: string; includeUnavailable?: boolean };

export const RERANK_POOL = 30;
export const KEEP = 5;
/** Reranker scores below this mean "not what they asked for". Tuned with `npm run eval -w api`. */
export const RELEVANT = 0.4;
const insensitive = (equals: string) => ({ equals, mode: "insensitive" as const });
// Prices are stored as 32-bit integers.
const toPrice = (value: number) => Math.min(Math.max(Math.round(value), 0), 2_147_483_647);

const specAtLeast = (product: CatalogueProduct, key: string, minimum: number | null) => {
  if (minimum === null) return true;
  const value = (product.specs as Record<string, unknown> | null)?.[key];
  return typeof value === "number" && value >= minimum;
};

/** Hard conditions run in SQL. Similarity never decides whether something fits a budget. */
async function filterRows(filters: Filters) {
  const rows = await prisma.product.findMany({
    where: {
      archivedAt: null,
      ...(filters.shopId ? { shopId: filters.shopId } : {}),
      // Unknown stock stays in, and is labelled as unconfirmed. Unavailable listings do not.
      ...(filters.includeUnavailable ? {} : { OR: [{ available: true }, { available: null }] }),
      // Shops name categories differently: a "Black abaya" filed under Clothing is still an abaya.
      ...(filters.category ? { AND: { OR: [{ category: insensitive(filters.category) }, { name: { contains: filters.category, mode: "insensitive" as const } }] } } : {}),
      ...(filters.brand ? { brand: insensitive(filters.brand) } : {}),
      ...(filters.condition ? { condition: insensitive(filters.condition) } : {}),
      priceEtb: {
        ...(filters.minPriceEtb !== null ? { gte: toPrice(filters.minPriceEtb) } : {}),
        ...(filters.maxPriceEtb !== null ? { lte: toPrice(filters.maxPriceEtb) } : {}),
      },
    },
    select: publicProduct,
    orderBy: [{ priceEtb: "asc" }, { id: "asc" }],
    take: 500,
  });
  return rows.filter((row) => specAtLeast(row, "ramGb", filters.minRamGb) && specAtLeast(row, "storageGb", filters.minStorageGb));
}

const words = (text: string) => [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, 24);

async function byVector(ids: string[], query: Query) {
  if (!search.models) return [];
  try {
    const vectors = await search.models.embed([...new Set([query.original, query.english])], "query");
    const distances = vectors.map((vector) => Prisma.sql`embedding <=> ${toVector(vector)}::vector`);
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE id = ANY(${ids}) AND embedding IS NOT NULL
      ORDER BY LEAST(${Prisma.join(distances)}), id LIMIT ${RERANK_POOL}`;
    return rows.map((row) => row.id);
  } catch (error) {
    console.error("Vector search failed, using keywords only:", (error as Error).message);
    return [];
  }
}

async function byKeyword(ids: string[], query: Query, keywords: string[]) {
  const terms = words([query.original, query.english, ...keywords].join(" "));
  if (!terms.length) return [];
  // Trigram similarity catches typos and partial model numbers, full text catches exact words.
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM (
      SELECT id,
        ts_rank(to_tsvector('simple', "searchText"), to_tsquery('simple', ${terms.join(" | ")})) * 2
          + GREATEST(word_similarity(${query.english}, "searchText"), word_similarity(${query.original}, "searchText")) AS score
      FROM "Product" WHERE id = ANY(${ids})
    ) ranked WHERE score > 0.15 ORDER BY score DESC, id LIMIT ${RERANK_POOL}`;
  return rows.map((row) => row.id);
}

/** Reciprocal rank fusion: being high in either list counts, being high in both counts more. */
export function fuse(lists: string[][], k = 60) {
  const scores = new Map<string, number>();
  for (const list of lists) list.forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1)));
  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export type Ranked = {
  products: CatalogueProduct[];
  /** True when nothing was relevant enough, so these are only the closest listings. */
  weak: boolean;
  method: "reranked" | "fused" | "filters";
};

/** Orders listings that already passed the filters. Works without Voyage, only less well. */
async function rank(rows: CatalogueProduct[], query: Query | null, keywords: string[]): Promise<Ranked> {
  if (!rows.length || !query?.english.trim()) return { products: rows, weak: false, method: "filters" };
  const ids = rows.map((row) => row.id);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const [vector, keyword] = await Promise.all([byVector(ids, query), byKeyword(ids, query, keywords)]);
  const fused = fuse([vector, keyword]).slice(0, RERANK_POOL);
  // Listings that fit the filters but share no words with the query go last instead of vanishing.
  const pool = [...fused, ...ids.filter((id) => !fused.includes(id))].slice(0, RERANK_POOL).map((id) => byId.get(id)!);
  if (search.models) {
    try {
      const texts = await prisma.product.findMany({ where: { id: { in: pool.map((row) => row.id) } }, select: { id: true, searchText: true } });
      const textOf = new Map(texts.map((row) => [row.id, row.searchText]));
      const scores = await search.models.rerank(query.english, pool.map((row) => textOf.get(row.id) || row.name));
      const scored = pool.map((row, index) => ({ row, score: scores[index] })).sort((a, b) => b.score - a.score);
      const relevant = scored.filter((item) => item.score >= RELEVANT);
      return { products: (relevant.length ? relevant : scored.slice(0, 3)).map((item) => item.row), weak: !relevant.length, method: "reranked" };
    } catch (error) {
      console.error("Reranking failed, using fused order:", (error as Error).message);
    }
  }
  return { products: pool, weak: false, method: "fused" };
}

export async function searchProducts(filters: Filters, query: Query | null, options: { keywords?: string[]; cheapestFirst?: boolean; keep?: number } = {}) {
  const ranked = await rank(await filterRows(filters), query, options.keywords ?? []);
  const products = options.cheapestFirst ? [...ranked.products].sort((a, b) => a.priceEtb - b.priceEtb) : ranked.products;
  return { ...ranked, products: products.slice(0, options.keep ?? KEEP) };
}

/**
 * Finds listings that fit. When nothing fits, conditions are dropped one group at a time
 * and `relaxed` names what was dropped, so the shopper is told rather than misled.
 */
export async function retrieve(needs: Needs, query: Query | null = null): Promise<Ranked & { relaxed: string[] }> {
  const { keywords, cheapestFirst, ...filters } = needs;
  const steps: { label: string; active: boolean; clear: Partial<Filters> }[] = [
    { label: "condition", active: needs.condition !== null, clear: { condition: null } },
    { label: "brand", active: needs.brand !== null, clear: { brand: null } },
    {
      label: "memory and storage",
      active: needs.minRamGb !== null || needs.minStorageGb !== null,
      clear: { minRamGb: null, minStorageGb: null },
    },
    {
      label: "budget",
      active: needs.minPriceEtb !== null || needs.maxPriceEtb !== null,
      clear: { minPriceEtb: null, maxPriceEtb: null },
    },
  ];
  let current: Filters = filters;
  const relaxed: string[] = [];
  let rows = await filterRows(current);
  for (const step of steps) {
    if (rows.length) break;
    if (!step.active) continue;
    current = { ...current, ...step.clear };
    relaxed.push(step.label);
    rows = await filterRows(current);
  }
  const ranked = await rank(rows, query, keywords);
  // Over budget, the nearest price is the useful one.
  const byPrice = cheapestFirst || relaxed.includes("budget");
  const products = byPrice ? [...ranked.products].sort((a, b) => a.priceEtb - b.priceEtb) : ranked.products;
  return { ...ranked, products: products.slice(0, KEEP), relaxed: products.length ? relaxed : [] };
}

export const findByIds = (ids: string[]) =>
  prisma.product.findMany({ where: { id: { in: ids }, archivedAt: null }, select: publicProduct });

/** What the model is allowed to know about a listing. */
const channelOf = (sourceUrl: string | null) => {
  const name = sourceUrl?.match(/^https:\/\/t\.me\/(\w+)\//)?.[1];
  return name ? `Telegram channel @${name}` : null;
};

export const describe = (product: CatalogueProduct) => ({
  id: product.id,
  name: product.name,
  category: product.category,
  brand: product.brand,
  priceEtb: product.priceEtb,
  condition: product.condition,
  model: product.model,
  specs: product.specs,
  description: product.description,
  availability: product.available === null ? "not confirmed by the seller" : product.available ? "available" : "unavailable",
  shop: product.shop.name,
  shopChannel: channelName(product.shop.channel) ?? "this shop has not connected a Telegram channel",
  // Always stated. When it was left out for some listings, the model guessed a channel.
  cameFrom: channelOf(product.sourceUrl) ?? "added by the shop itself, not from any Telegram channel post",
});
