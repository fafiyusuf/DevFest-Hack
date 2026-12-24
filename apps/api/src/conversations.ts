import type { Prisma } from "@prisma/client";
import { runAgent, type AgentRequest, type AgentResult, type AgentTurn } from "./agent/agent.js";
import type { PendingOrder } from "./agent/tools.js";
import { AiError, type AiProvider } from "./ai/provider.js";
import type { Language } from "./ai/shopper.js";
import { prisma } from "./db.js";
import { asLanguage, guessLanguage, t } from "./i18n.js";
import { notifyOwnerOfQuestion, notifyShopper } from "./telegram/notify.js";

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
  summary: true,
  runs: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, steps: true, outcome: true, latencyMs: true, tokens: true, createdAt: true } },
  escalations: {
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, question: true, customerText: true, reason: true, status: true, sellerAnswer: true, saveState: true, createdAt: true },
  },
} satisfies Prisma.ConversationSelect;

/** The language a person chose in the app or the bot. Undefined means: follow their messages. */
export async function chosenLanguage(telegramUserId: string): Promise<Language | undefined> {
  const user = await prisma.telegramUser.findUnique({ where: { id: telegramUserId } });
  return user?.language ? asLanguage(user.language) : undefined;
}

/** Stores the shopper's message, then lets the shop's agent answer unless a person has taken over. */
export async function receiveShopperMessage(provider: AiProvider | null, conversationId: string, text: string) {
  const conversation = await prisma.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date(), messages: { create: { role: "shopper", text } } },
    include: { shop: true },
  });
  if (conversation.status === "seller") return;
  const language = await chosenLanguage(conversation.telegramUserId);
  if (!conversation.shop.agentEnabled) {
    await passToSeller(conversationId, text, t(asLanguage(conversation.shop.ownerLanguage), "system.agentOff"), null);
    return;
  }
  try {
    const result = await runAgent(provider, { ...(await agentInput(conversationId)), question: text, language });
    await record(conversationId, result, text);
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    const notice = t(language ?? guessLanguage(text), "system.passedToSeller");
    await passToSeller(conversationId, text, t(asLanguage(conversation.shop.ownerLanguage), "system.agentUnavailable"), notice);
  }
}

/** Everything the agent resumes from. All of it lives in the database. */
export async function agentInput(conversationId: string): Promise<Omit<AgentRequest, "question" | "language">> {
  const conversation = await prisma.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: { shop: true, messages: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 13 } },
  });
  const [latest, ...earlier] = conversation.messages;
  return {
    shop: conversation.shop,
    productId: conversation.productId,
    history: (latest?.role === "shopper" ? earlier : conversation.messages)
      .reverse()
      .filter((message) => message.role !== "system")
      .map((message) => ({ role: message.role as AgentTurn["role"], text: message.text })),
    summary: conversation.summary,
    pendingOrder: conversation.pendingOrder as PendingOrder | null,
    conversationId,
    customer: { id: conversation.telegramUserId, name: conversation.shopperName ?? "Shopper" },
  };
}

/**
 * Saves the reply, the trace and any question for the owner together. The seller may take over
 * while the model is still writing. In that case the late reply is dropped, but the trace is kept.
 */
export async function record(conversationId: string, result: AgentResult, customerText: string) {
  const { steps, outcome, latencyMs, tokens, escalation } = result;
  const escalationId = await prisma.$transaction(async (tx) => {
    await tx.agentRun.create({ data: { conversationId, steps: steps as unknown as Prisma.InputJsonValue, outcome, latencyMs, tokens } });
    const { count } = await tx.conversation.updateMany({
      where: { id: conversationId, status: { not: "seller" } },
      // An earlier open question stays flagged even if the agent can answer the latest one.
      data: { updatedAt: new Date(), ...(escalation ? { status: "needs_seller", escalationReason: escalation.reason } : {}) },
    });
    if (!count) return null;
    await tx.message.create({
      data: { conversationId, role: outcome === "failed" ? "system" : "agent", text: result.text, escalated: Boolean(escalation) },
    });
    if (!escalation) return null;
    return (await tx.escalation.create({ data: { conversationId, customerText, ...escalation } })).id;
  });
  if (escalationId) await notifyOwnerOfQuestion(escalationId);
}

async function passToSeller(conversationId: string, customerText: string, reason: string, notice: string | null) {
  const escalationId = await prisma.$transaction(async (tx) => {
    const { count } = await tx.conversation.updateMany({
      where: { id: conversationId, status: { not: "seller" } },
      data: { status: "needs_seller", escalationReason: reason, updatedAt: new Date() },
    });
    if (!count) return null;
    if (notice) await tx.message.create({ data: { conversationId, role: "system", text: notice, escalated: true } });
    const { productId } = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { productId: true } });
    return (await tx.escalation.create({ data: { conversationId, customerText, question: customerText, reason, productId } })).id;
  });
  if (escalationId) await notifyOwnerOfQuestion(escalationId);
}

/** The seller writes to the customer directly. The agent stays silent until they hand back. */
export async function sellerReplies(conversationId: string, text: string) {
  await prisma.$transaction([
    prisma.escalation.updateMany({ where: { conversationId, status: "open" }, data: { status: "closed", sellerAnswer: text, answeredAt: new Date() } }),
    prisma.conversation.update({
      where: { id: conversationId },
      data: { status: "seller", escalationReason: null, updatedAt: new Date(), messages: { create: { role: "seller", text } } },
    }),
  ]);
  void notifyShopper(conversationId, text);
}
