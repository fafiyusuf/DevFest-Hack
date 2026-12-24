import type { Prisma } from "@prisma/client";
import { prisma, publicProduct } from "../db.js";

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
};

export const MAX_CANDIDATES = 12;
const insensitive = (equals: string) => ({ equals, mode: "insensitive" as const });
// Prices are stored as 32-bit integers.
const toPrice = (value: number) => Math.min(Math.max(Math.round(value), 0), 2_147_483_647);

const specAtLeast = (product: CatalogueProduct, key: string, minimum: number | null) => {
  if (minimum === null) return true;
  const value = (product.specs as Record<string, unknown> | null)?.[key];
  return typeof value === "number" && value >= minimum;
};

async function find(needs: Needs) {
  const rows = await prisma.product.findMany({
    where: {
      archivedAt: null,
      // Unknown stock stays in, and is labelled as unconfirmed. Unavailable listings do not.
      OR: [{ available: true }, { available: null }],
      ...(needs.category ? { category: insensitive(needs.category) } : {}),
      ...(needs.brand ? { brand: insensitive(needs.brand) } : {}),
      ...(needs.condition ? { condition: insensitive(needs.condition) } : {}),
      priceEtb: {
        ...(needs.minPriceEtb !== null ? { gte: toPrice(needs.minPriceEtb) } : {}),
        ...(needs.maxPriceEtb !== null ? { lte: toPrice(needs.maxPriceEtb) } : {}),
      },
    },
    select: publicProduct,
    orderBy: [{ priceEtb: "asc" }, { id: "asc" }],
    take: 500,
  });
  const score = (product: CatalogueProduct) => {
    const text = [product.name, product.description, JSON.stringify(product.specs)].join(" ").toLowerCase();
    return needs.keywords.filter((keyword) => text.includes(keyword.toLowerCase())).length;
  };
  return rows
    .filter((row) => specAtLeast(row, "ramGb", needs.minRamGb) && specAtLeast(row, "storageGb", needs.minStorageGb))
    .map((row) => ({ row, score: score(row) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES)
    .map(({ row }) => row);
}

/**
 * Finds listings that fit. When nothing fits, conditions are dropped one group at a time
 * and `relaxed` names what was dropped, so the shopper is told rather than misled.
 */
export async function retrieve(needs: Needs): Promise<{ products: CatalogueProduct[]; relaxed: string[] }> {
  const steps: { label: string; active: boolean; clear: Partial<Needs> }[] = [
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
  let current = needs;
  const relaxed: string[] = [];
  let products = await find(current);
  for (const step of steps) {
    if (products.length) break;
    if (!step.active) continue;
    current = { ...current, ...step.clear };
    relaxed.push(step.label);
    products = await find(current);
  }
  return { products, relaxed: products.length ? relaxed : [] };
}

export const findByIds = (ids: string[]) =>
  prisma.product.findMany({ where: { id: { in: ids }, archivedAt: null }, select: publicProduct });

/** What the model is allowed to know about a listing. */
export const describe = (product: CatalogueProduct) => ({
  id: product.id,
  name: product.name,
  category: product.category,
  brand: product.brand,
  priceEtb: product.priceEtb,
  condition: product.condition,
  specs: product.specs,
  description: product.description,
  availability: product.available === null ? "not confirmed by the seller" : product.available ? "available" : "unavailable",
  shop: product.shop.name,
});
