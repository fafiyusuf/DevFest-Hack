import { prisma } from "./db.js";
import { HttpError } from "./http.js";

export const TRIAL_DAYS = 14;
export const isPro = (proUntil: Date | null) => proUntil !== null && proUntil > new Date();

/** One free trial per shop, once it has something to feature. Nothing is charged, and it ends by itself. */
export async function startTrial(shopId: string) {
  const { count } = await prisma.shop.updateMany({
    where: { id: shopId, proUntil: null, products: { some: { archivedAt: null } } },
    data: { proUntil: new Date(Date.now() + TRIAL_DAYS * 86_400_000) },
  });
  if (count) return;
  const { proUntil } = await prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: { proUntil: true } });
  throw proUntil ? new HttpError(409, "This shop already used its trial") : new HttpError(422, "Add a product first");
}
