import type { CatalogueProduct } from "./ai/catalogue.js";
import { channelName, prisma } from "./db.js";
import { isPro } from "./pro.js";

export const MIN_COMPARABLE = 3;
/** From here on a range is shown without the "limited data" label. */
export const GOOD_COMPARABLE = 5;

/** Several listings from one shop are one opinion about the price. */
export const MIN_SHOPS = 2;
/** Prices nobody has stood by for this long are left out. */
const FRESH_MS = 45 * 24 * 60 * 60 * 1000;

const current = () => ({ archivedAt: null, OR: [{ available: true }, { available: null }], confirmedAt: { gt: new Date(Date.now() - FRESH_MS) } });

/** Drops prices that can only be typing errors or another currency, such as 450 among 45,000s. */
function withoutTypos<Row extends { priceEtb: number }>(rows: Row[]) {
  if (rows.length < MIN_COMPARABLE) return rows;
  const middle = [...rows].sort((a, b) => a.priceEtb - b.priceEtb)[Math.floor(rows.length / 2)].priceEtb;
  return rows.filter((row) => row.priceEtb >= middle / 4 && row.priceEtb <= middle * 4);
}
const shops = (rows: { shopId: string }[]) => new Set(rows.map((row) => row.shopId)).size;

type Listing = {
  id: string;
  priceEtb: number;
  condition: string;
  shopId: string;
  channel: string | null;
  shopName: string;
  sourceUrl: string | null;
  isSample: boolean;
  confirmedAt: Date;
  specs: unknown;
};

/** Statistics over listed prices only. Returns null when too few listings are comparable. */
export function priceStats(prices: number[]) {
  if (prices.length < MIN_COMPARABLE) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
  return { lowest: sorted[0], highest: sorted[sorted.length - 1], median };
}

const spec = (specs: unknown, key: string) => (specs as Record<string, unknown> | null)?.[key] ?? null;

/**
 * Comparable means another listing of the same category, brand, model, memory, storage and
 * condition, still listed and not marked unavailable. When fewer than three match, any
 * condition counts, and `match` says so. The listing itself and repeats are left out.
 */
export async function comparableListings(product: {
  id: string;
  category: string;
  brand: string | null;
  model: string | null;
  condition: string;
  specs: unknown;
  isSample: boolean;
}) {
  let all: Listing[] = [];
  if (product.brand && product.model) {
    const rows = await prisma.product.findMany({
      where: {
        id: { not: product.id },
        category: { equals: product.category, mode: "insensitive" },
        brand: { equals: product.brand, mode: "insensitive" },
        model: { equals: product.model, mode: "insensitive" },
        ...current(),
        // Fictional listings never count towards a real price, or the other way round.
        isSample: product.isSample,
      },
      select: { id: true, priceEtb: true, condition: true, specs: true, sourceUrl: true, isSample: true, confirmedAt: true, shop: { select: { id: true, name: true, channel: { select: { username: true } } } } },
      orderBy: { priceEtb: "asc" },
    });
    all = withoutTypos(rows
      .filter((row) => ["ramGb", "storageGb"].every((key) => spec(row.specs, key) === spec(product.specs, key)))
      .map(({ shop, ...row }) => ({ ...row, shopId: shop.id, shopName: shop.name, channel: channelName(shop.channel) }))
      // The same shop listing the same thing at the same price twice is one offer.
      .filter((row, index, list) => list.findIndex((other) => other.shopId === row.shopId && other.priceEtb === row.priceEtb && other.condition === row.condition) === index));
  }
  const sameCondition = all.filter((row) => row.condition === product.condition);
  const enough = (rows: Listing[]) => rows.length >= MIN_COMPARABLE && shops(rows) >= MIN_SHOPS;
  const match = enough(sameCondition) ? ("same_condition" as const) : ("any_condition" as const);
  const listings = match === "same_condition" ? sameCondition : all;
  const dates = listings.map((row) => row.confirmedAt.getTime());
  return {
    minimumListings: MIN_COMPARABLE,
    count: listings.length,
    minimumShops: MIN_SHOPS,
    shopCount: shops(listings),
    match,
    confidence: !enough(listings) ? ("none" as const) : listings.length >= GOOD_COMPARABLE ? ("good" as const) : ("limited" as const),
    stats: enough(listings) ? priceStats(listings.map((listing) => listing.priceEtb)) : null,
    oldest: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
    newest: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
    includesSample: listings.some((listing) => listing.isSample),
    listings: listings.map(({ specs: _specs, ...listing }) => listing),
  };
}

/** Models listed often enough to show a price range, most listed first. */
export async function priceRanges() {
  const rows = await prisma.product.findMany({
    where: { ...current(), brand: { not: null }, model: { not: null } },
    select: { id: true, name: true, category: true, brand: true, model: true, specs: true, priceEtb: true, isSample: true, shopId: true },
    orderBy: { priceEtb: "asc" },
  });
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = JSON.stringify([row.isSample, row.category.toLowerCase(), row.brand!.toLowerCase(), row.model!.toLowerCase(), spec(row.specs, "ramGb"), spec(row.specs, "storageGb")]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .flatMap((rows) => {
      const group = withoutTypos(rows);
      if (shops(group) < MIN_SHOPS) return [];
      const stats = priceStats(group.map((row) => row.priceEtb));
      return stats
        ? [
            {
              productId: group[0].id,
              name: group[0].name,
              count: group.length,
              shopCount: shops(group),
              isSample: group[0].isSample,
              ...stats,
            },
          ]
        : [];
    })
    .sort((a, b) => Number(a.isSample) - Number(b.isSample) || b.count - a.count)
    .slice(0, 5);
}

const sameThing = (row: Pick<CatalogueProduct, "isSample" | "category" | "brand" | "model" | "condition" | "specs">) =>
  JSON.stringify([row.isSample, row.category.toLowerCase(), row.brand?.toLowerCase(), row.model?.toLowerCase(), row.condition.toLowerCase(), spec(row.specs, "ramGb"), spec(row.specs, "storageGb")]);

/**
 * Listings as shoppers see them: with the seller, and the lowest listed price of the same item in
 * the same condition when at least two shops list it. A Pro shop is labelled, never ranked higher here.
 */
export async function listed<Row extends CatalogueProduct>(products: Row[]) {
  const comparable = products.filter((row) => row.brand && row.model && row.available !== false);
  const rows = comparable.length
    ? await prisma.product.findMany({
        where: { ...current(), brand: { in: [...new Set(comparable.map((row) => row.brand!))], mode: "insensitive" }, model: { not: null } },
        select: { shopId: true, priceEtb: true, isSample: true, category: true, brand: true, model: true, condition: true, specs: true },
      })
    : [];
  const groups = new Map<string, typeof rows>();
  for (const row of rows) groups.set(sameThing(row), [...(groups.get(sameThing(row)) ?? []), row]);
  return products.map(({ shop: { proUntil, channel, ...shop }, ...product }) => {
    const group = product.brand && product.model && product.available !== false ? withoutTypos(groups.get(sameThing(product)) ?? []) : [];
    const shopCount = new Set([...group.map((row) => row.shopId), shop.id]).size;
    return {
      ...product,
      shop: { ...shop, pro: isPro(proUntil), channel: channelName(channel) },
      market: shopCount >= MIN_SHOPS ? { shops: shopCount, lowestEtb: Math.min(product.priceEtb, ...group.map((row) => row.priceEtb)) } : null,
    };
  });
}
