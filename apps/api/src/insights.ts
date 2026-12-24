import { prisma } from "./db.js";

export const MIN_COMPARABLE = 3;
/** From here on a range is shown without the "limited data" label. */
export const GOOD_COMPARABLE = 5;

type Listing = {
  id: string;
  priceEtb: number;
  condition: string;
  shopId: string;
  shopName: string;
  sourceUrl: string | null;
  isSample: boolean;
  updatedAt: Date;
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
}) {
  let all: Listing[] = [];
  if (product.brand && product.model) {
    const rows = await prisma.product.findMany({
      where: {
        id: { not: product.id },
        category: { equals: product.category, mode: "insensitive" },
        brand: { equals: product.brand, mode: "insensitive" },
        model: { equals: product.model, mode: "insensitive" },
        archivedAt: null,
        OR: [{ available: true }, { available: null }],
      },
      select: { id: true, priceEtb: true, condition: true, specs: true, sourceUrl: true, isSample: true, updatedAt: true, shop: { select: { id: true, name: true } } },
      orderBy: { priceEtb: "asc" },
    });
    all = rows
      .filter((row) => ["ramGb", "storageGb"].every((key) => spec(row.specs, key) === spec(product.specs, key)))
      .map(({ shop, ...row }) => ({ ...row, shopId: shop.id, shopName: shop.name }))
      // The same shop listing the same thing at the same price twice is one offer.
      .filter((row, index, list) => list.findIndex((other) => other.shopId === row.shopId && other.priceEtb === row.priceEtb && other.condition === row.condition) === index);
  }
  const sameCondition = all.filter((row) => row.condition === product.condition);
  const match = sameCondition.length >= MIN_COMPARABLE ? ("same_condition" as const) : ("any_condition" as const);
  const listings = match === "same_condition" ? sameCondition : all;
  const dates = listings.map((row) => row.updatedAt.getTime());
  return {
    minimumListings: MIN_COMPARABLE,
    count: listings.length,
    shopCount: new Set(listings.map((listing) => listing.shopId)).size,
    match,
    confidence: listings.length >= GOOD_COMPARABLE ? ("good" as const) : listings.length >= MIN_COMPARABLE ? ("limited" as const) : ("none" as const),
    stats: priceStats(listings.map((listing) => listing.priceEtb)),
    oldest: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
    newest: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
    includesSample: listings.some((listing) => listing.isSample),
    listings: listings.map(({ specs: _specs, ...listing }) => listing),
  };
}

/** Models listed often enough to show a price range, most listed first. */
export async function priceRanges() {
  const rows = await prisma.product.findMany({
    where: { archivedAt: null, OR: [{ available: true }, { available: null }], brand: { not: null }, model: { not: null } },
    select: { id: true, name: true, category: true, brand: true, model: true, specs: true, priceEtb: true, isSample: true, shopId: true },
    orderBy: { priceEtb: "asc" },
  });
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = JSON.stringify([row.category, row.brand, row.model, spec(row.specs, "ramGb"), spec(row.specs, "storageGb")]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()]
    .flatMap((group) => {
      const stats = priceStats(group.map((row) => row.priceEtb));
      return stats
        ? [
            {
              productId: group[0].id,
              name: group[0].name,
              count: group.length,
              shopCount: new Set(group.map((row) => row.shopId)).size,
              isSample: group.some((row) => row.isSample),
              ...stats,
            },
          ]
        : [];
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}
