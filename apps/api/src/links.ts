import crypto from "node:crypto";
import { prisma } from "./db.js";

const LIFETIME_MS = 15 * 60 * 1000;
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

/** A link that works once, for fifteen minutes. Only its hash is stored. */
export async function createLinkToken(shopId: string, purpose: "connect" | "login") {
  const token = crypto.randomBytes(24).toString("base64url");
  await prisma.linkToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.linkToken.create({ data: { tokenHash: sha256(token), shopId, purpose, expiresAt: new Date(Date.now() + LIFETIME_MS) } });
  return token;
}

/** Returns the shop, or null when the link is unknown, used or expired. */
export async function useLinkToken(token: string, purpose: "connect" | "login") {
  const where = { tokenHash: sha256(token), purpose, expiresAt: { gt: new Date() } };
  const row = await prisma.linkToken.findFirst({ where });
  if (!row) return null;
  const { count } = await prisma.linkToken.deleteMany({ where });
  return count ? row.shopId : null;
}
