import { prisma } from "./db.js";

/** An offer counts for two days, and only while the listed price stays the same. */
const OFFER_MS = 48 * 60 * 60 * 1000;
/** After this many tries the owner decides. It also keeps anyone from finding the limit by trying prices. */
export const MAX_ROUNDS = 6;
/** How far each counter-offer goes from the listed price towards the seller's limit. */
const STEPS = [0.4, 0.7, 0.9];

export type Decision = "accept" | "counter" | "too_low" | "name_a_price" | "final" | "owner";

/**
 * Decides on one offer. Plain code, so no wording can talk it below the seller's limit.
 * `standing` is the lowest price this customer was already told, or the listed price.
 */
export function decide({ listed, limit, standing, rounds, offer }: { listed: number; limit: number; standing: number; rounds: number; offer: number | null }): { decision: Decision; price: number; rounds: number } {
  if (offer !== null && offer >= standing) return { decision: "accept", price: standing, rounds };
  const round = rounds + 1;
  if (round > MAX_ROUNDS) return { decision: "owner", price: standing, rounds };
  // "What is your last price?" earns one step. After that the customer has to name a price.
  if (offer === null && rounds > 0) return { decision: "name_a_price", price: standing, rounds: round };
  if (offer !== null && offer < limit && offer < listed / 2) return { decision: "too_low", price: standing, rounds: round };

  const gap = listed - limit;
  const unit = [1000, 500, 100, 50, 10, 5].find((size) => size <= gap / 5) ?? 1;
  const target = Math.ceil((listed - gap * STEPS[Math.min(round, STEPS.length) - 1]) / unit) * unit;
  const next = Math.max(limit, Math.min(standing, target));
  if (offer !== null && offer >= limit && (offer >= next || round >= STEPS.length)) return { decision: "accept", price: offer, rounds: round };
  return { decision: next < standing ? "counter" : "final", price: next, rounds: round };
}

type Offer = { offerEtb: number | null; offerListedEtb: number | null; offerRounds: number; offerAt: Date | null };
const offerFields = { offerEtb: true, offerListedEtb: true, offerRounds: true, offerAt: true } as const;
type Priced = { id: string; priceEtb: number };

const current = (row: Offer, product: Priced) => row.offerListedEtb === product.priceEtb && row.offerAt !== null && Date.now() - row.offerAt.getTime() < OFFER_MS;

/** The private limit, or null when the seller did not allow bargaining on this product. */
async function limitOf(product: Priced) {
  const { minPriceEtb } = await prisma.product.findUniqueOrThrow({ where: { id: product.id }, select: { minPriceEtb: true } });
  return minPriceEtb !== null && minPriceEtb < product.priceEtb ? minPriceEtb : null;
}

export const canBargain = async (product: Priced) => (await limitOf(product)) !== null;

/** The lower price this customer was given and can still use, or null. */
export async function offeredPrice(where: { id: string } | { telegramUserId: string }, product: Priced) {
  const row = await prisma.conversation.findFirst({ where: { ...where, productId: product.id }, select: offerFields });
  if (!row?.offerEtb || !current(row, product) || row.offerEtb >= product.priceEtb) return null;
  // The seller may have raised the limit or stopped bargaining since.
  const limit = await limitOf(product);
  return limit !== null && row.offerEtb >= limit ? row.offerEtb : null;
}

/** Handles one offer in a conversation. Null when there is no limit to bargain with. Without a conversation (a test), nothing is kept. */
export async function bargain(conversationId: string | null, product: Priced, offer: number | null) {
  const limit = await limitOf(product);
  if (limit === null) return null;
  const row = conversationId ? await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: offerFields }) : null;
  const kept = row && current(row, product) ? row : null;
  const standing = kept?.offerEtb && kept.offerEtb >= limit ? kept.offerEtb : product.priceEtb;
  const result = decide({ listed: product.priceEtb, limit, standing, rounds: kept?.offerRounds ?? 0, offer });
  if (row) {
    // The old round is part of the update, so two messages at once cannot both use it.
    const { count } = await prisma.conversation.updateMany({
      where: { id: conversationId!, offerRounds: row.offerRounds, offerEtb: row.offerEtb },
      data: { offerEtb: result.price, offerListedEtb: product.priceEtb, offerRounds: result.rounds, offerAt: new Date() },
    });
    if (!count) return { decision: "final" as const, price: standing, rounds: row.offerRounds };
  }
  return result;
}
