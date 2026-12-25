import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { indexProduct } from "./ai/indexing.js";
import { prisma } from "./db.js";
import { env } from "./env.js";

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

export const productInput = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  brand: optionalText(60),
  model: optionalText(80),
  priceEtb: z.number().int().min(1).max(1_000_000_000),
  minPriceEtb: z.number().int().min(1).max(1_000_000_000).nullable().optional(),
  condition: z.enum(["new", "used", "refurbished"]),
  available: z.boolean().nullable(),
  description: optionalText(2000),
  specs: z
    .record(z.string().trim().min(1).max(40), z.union([z.number().min(0).max(1_000_000_000), z.string().trim().min(1).max(120)]))
    .refine((specs) => Object.keys(specs).length <= 20, "Use at most 20 specifications"),
});
export type ProductInput = z.output<typeof productInput>;

export const sellerProduct = {
  id: true,
  name: true,
  category: true,
  brand: true,
  model: true,
  priceEtb: true,
  minPriceEtb: true,
  condition: true,
  specs: true,
  description: true,
  imageUrl: true,
  available: true,
  isSample: true,
  embeddingStatus: true,
  createdAt: true,
  updatedAt: true,
  confirmedAt: true,
  origin: true,
  sourceUrl: true,
} as const;

/** Channels filled with made-up posts for the demo. What comes from them is always labelled as sample data. */
export const isDemoSource = (sourceUrl: string | null | undefined) => env.demoChannels.includes(sourceUrl?.match(/^https:\/\/t\.me\/(\w+)\//)?.[1].toLowerCase() ?? "");

// Every product write goes through these two, so none can skip indexing. The embedding is made
// before the response is sent: a saved product is searchable at once.

export async function createProduct(shopId: string, data: ProductInput & { imageUrl?: string; imagePublicId?: string; origin?: "manual" | "photo" | "channel"; sourceUrl?: string }) {
  const { isSample } = await prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: { isSample: true } });
  // A sample shop only has sample listings, whoever adds them.
  const { id } = await prisma.product.create({ data: { ...data, isSample: isSample || isDemoSource(data.sourceUrl), shopId }, select: { id: true } });
  await indexProduct(id);
  return prisma.product.findUniqueOrThrow({ where: { id }, select: sellerProduct });
}

export async function updateProduct(id: string, data: Prisma.ProductUpdateInput) {
  await prisma.product.update({ where: { id }, data });
  await indexProduct(id);
  return prisma.product.findUniqueOrThrow({ where: { id }, select: sellerProduct });
}
