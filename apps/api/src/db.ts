import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

/** Product fields that are safe to send to anyone. `proUntil` becomes `pro` in `listed()`. */
export const publicProduct = {
  id: true,
  name: true,
  category: true,
  brand: true,
  model: true,
  priceEtb: true,
  condition: true,
  specs: true,
  description: true,
  imageUrl: true,
  available: true,
  sourceUrl: true,
  isSample: true,
  updatedAt: true,
  confirmedAt: true,
  shop: { select: { id: true, name: true, location: true, isSample: true, proUntil: true } },
} as const;
