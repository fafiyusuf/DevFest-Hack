import type { Prisma } from "@prisma/client";
import { answerForShop, type AgentTurn } from "./ai/sellerAgent.js";
import { AiError, type AiProvider } from "./ai/provider.js";
import { prisma } from "./db.js";

const messages = {
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { id: true, role: true, text: true, escalated: true, createdAt: true },
} satisfies Prisma.Conversation$messagesArgs;

const product = {
  select: { id: true, name: true, priceEtb: true, imageUrl: true, available: true, isSample: true, archivedAt: true },
} as const;

export const shopperThread = {
  id: true,
  status: true,
  updatedAt: true,
  product,
  shop: { select: { id: true, name: true } },
  messages,
} satisfies Prisma.ConversationSelect;

export const sellerThread = {
  id: true,
  status: true,
  escalationReason: true,
  shopperName: true,
  createdAt: true,
  updatedAt: true,
  product,
  messages,
} satisfies Prisma.ConversationSelect;

/** Stores the shopper's message, then lets the shop's agent answer unless a person has taken over. */
export async function receiveShopperMessage(provider: AiProvider | null, conversationId: string, text: string) {
  const conversation = await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date(), messages: { create: { role: "shopper", text } } },
    include: { shop: true, messages: { orderBy: { createdAt: "desc" }, take: 13 } },
  });
  if (conversation.status === "seller") return;
  if (!conversation.shop.agentEnabled) {
    await escalate(conversationId, "The AI agent is switched off for this shop.");
    return;
  }

  const history = conversation.messages
    .slice(1)
    .reverse()
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role as AgentTurn["role"], text: message.text }));
  try {
    const reply = await answerForShop(provider, {
      shop: conversation.shop,
      productId: conversation.productId,
      history,
      question: text,
    });
    await addUnlessSellerActive(conversationId, { role: "agent", text: reply.text, escalated: reply.escalated }, reply.reason);
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    await addUnlessSellerActive(
      conversationId,
      { role: "system", text: "The shop's AI agent could not answer. Your message was passed to the seller.", escalated: true },
      "The AI agent was unavailable, so this question has no answer yet.",
    );
  }
}

const escalate = (id: string, escalationReason: string) =>
  prisma.conversation.updateMany({
    where: { id, status: { not: "seller" } },
    data: { status: "needs_seller", escalationReason, updatedAt: new Date() },
  });

/** The seller may take over while the model is still writing. In that case the late answer is dropped. */
async function addUnlessSellerActive(
  conversationId: string,
  message: { role: "agent" | "system"; text: string; escalated: boolean },
  reason: string | null,
) {
  await prisma.$transaction(async (tx) => {
    // An earlier open question stays flagged even if the agent can answer the latest one.
    const { count } = await tx.conversation.updateMany({
      where: { id: conversationId, status: { not: "seller" } },
      data: { updatedAt: new Date(), ...(message.escalated ? { status: "needs_seller", escalationReason: reason } : {}) },
    });
    if (count) await tx.message.create({ data: { conversationId, ...message } });
  });
}
