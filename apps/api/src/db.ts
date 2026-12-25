import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

/** Product fields that are safe to send to anyone. `listed()` turns `proUntil` into `pro` and the channel into "@name". */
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
  shop: { select: { id: true, name: true, location: true, isSample: true, proUntil: true, channel: { select: { username: true } } } },
} as const;

/** The public channel its owner connected and proved to run. Null when there is none: a name is never guessed. */
export const channelName = (channel: { username: string } | null) => (channel ? `@${channel.username.replace(/^@/, "")}` : null);
