import { prisma } from "./db.js";

export const MIN_COMPARABLE = 3;

type Listing = { id: string; priceEtb: number; condition: string; shopId: string; shopName: string; specs: unknown };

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
 * Comparable means the same category, brand, model, memory and storage, still listed
 * and not marked unavailable. Condition can differ, so it is returned for display.
 */
export async function comparableListings(product: {
  category: string;
  brand: string | null;
  model: string | null;
  specs: unknown;
}) {
  let listings: Listing[] = [];
  if (product.brand && product.model) {
    const rows = await prisma.product.findMany({
      where: {
        category: product.category,
        brand: product.brand,
        model: product.model,
        archivedAt: null,
        OR: [{ available: true }, { available: null }],
      },
      select: { id: true, priceEtb: true, condition: true, specs: true, shop: { select: { id: true, name: true } } },
      orderBy: { priceEtb: "asc" },
    });
    listings = rows
      .filter((row) => ["ramGb", "storageGb"].every((key) => spec(row.specs, key) === spec(product.specs, key)))
      .map(({ shop, ...row }) => ({ ...row, shopId: shop.id, shopName: shop.name }));
  }
  return {
    minimumListings: MIN_COMPARABLE,
    count: listings.length,
    shopCount: new Set(listings.map((listing) => listing.shopId)).size,
    stats: priceStats(listings.map((listing) => listing.priceEtb)),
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
