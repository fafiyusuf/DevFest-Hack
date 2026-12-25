import { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { HttpError } from "./http.js";
import { asLanguage, t } from "./i18n.js";
import { notifyOwnerOfOrder, notifyShopperOfDecision } from "./telegram/notify.js";

export const ORDER_STATUSES = ["pending", "under_review", "confirmed", "rejected", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** For each new status, the statuses a seller may move from. */
export const SELLER_MOVES: Record<Exclude<OrderStatus, "pending">, OrderStatus[]> = {
  under_review: ["pending"],
  confirmed: ["pending", "under_review"],
  rejected: ["pending", "under_review"],
  cancelled: ["confirmed"],
};

export const OPEN_STATUSES: OrderStatus[] = ["pending", "under_review"];

export class OrderError extends Error {}

function handoffNote(value: string | null | undefined) {
  const note = value?.trim();
  if (!note || note.length < 20 || note.length > 500) {
    throw new HttpError(422, "Add pickup or delivery, payment, and clear next steps before accepting this request.");
  }
  return note;
}

/** The order update also appears in the existing product conversation, even if Telegram DMs fail. */
async function addUpdateToConversation(orderId: string) {
  const order = await prisma.orderRequest.findUniqueOrThrow({
    where: { id: orderId },
    include: { product: { include: { shop: { select: { name: true } } } } },
  });
  const thread = await prisma.conversation.findUnique({
    where: { productId_telegramUserId: { productId: order.productId, telegramUserId: order.telegramUserId } },
    select: { id: true },
  });
  if (!thread) return;
  const language = asLanguage((await prisma.telegramUser.findUnique({ where: { id: order.telegramUserId } }))?.language);
  const message = t(language, order.status === "confirmed" ? "bot.orderAccepted" : order.status === "cancelled" ? "bot.orderCancelled" : "bot.orderRejected", {
    shop: order.product.shop.name,
    product: order.product.name,
  });
  const nextSteps = order.status === "confirmed" ? order.sellerNote || t(language, "activity.confirmed") : order.sellerNote;
  await prisma.conversation.update({
    where: { id: thread.id },
    data: { updatedAt: new Date(), messages: { create: { role: "system", text: nextSteps ? `${message}\n\n${nextSteps}` : message } } },
  });
}

export const shopperOrder = {
  id: true,
  quantity: true,
  priceEtb: true,
  message: true,
  status: true,
  sellerNote: true,
  createdAt: true,
  updatedAt: true,
  product: { select: { id: true, name: true, imageUrl: true, isSample: true, shop: { select: { id: true, name: true } } } },
} as const;

/**
 * Records a request with the listed or agreed price at this moment. The database allows one open request
 * per shopper and product, so a double tap or a repeated agent call cannot create a second.
 */
export async function createOrderRequest({
  product,
  shopper,
  quantity,
  message,
  agreedPriceEtb = null,
}: {
  product: { id: string; priceEtb: number; available: boolean | null };
  shopper: { id: string; name: string };
  quantity: number;
  message: string | null;
  /** Lower than the listed price, from bargaining. */
  agreedPriceEtb?: number | null;
}) {
  if (product.available === false) throw new OrderError("The seller has marked this product as unavailable");
  try {
    const order = await prisma.orderRequest.create({
      data: { productId: product.id, telegramUserId: shopper.id, shopperName: shopper.name, quantity, message, priceEtb: agreedPriceEtb ?? product.priceEtb, listedPriceEtb: agreedPriceEtb === null ? null : product.priceEtb },
      select: shopperOrder,
    });
    void notifyOwnerOfOrder(order.id);
    return order;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new OrderError("You already have an open request for this product");
    }
    throw error;
  }
}

export const sellerOrder = {
  id: true,
  shopperName: true,
  quantity: true,
  priceEtb: true,
  listedPriceEtb: true,
  message: true,
  status: true,
  sellerNote: true,
  createdAt: true,
  updatedAt: true,
  product: { select: { id: true, name: true, imageUrl: true, priceEtb: true, available: true, isSample: true } },
} as const;

/** A decision by the seller, from the dashboard or from Telegram. */
export async function decideOrder(id: string, shopId: string, status: Exclude<OrderStatus, "pending">, sellerNote?: string | null) {
  const where = { id, product: { shopId } };
  if (!(await prisma.orderRequest.findFirst({ where, select: { id: true } }))) throw new HttpError(404, "Request not found");
  const note = status === "confirmed" ? handoffNote(sellerNote) : status === "cancelled" ? sellerNote ?? null : sellerNote;
  // The allowed starting statuses are part of the update, so two simultaneous decisions cannot both win.
  const { count } = await prisma.orderRequest.updateMany({
    where: { ...where, status: { in: SELLER_MOVES[status] } },
    data: { status, ...(note !== undefined ? { sellerNote: note } : {}) },
  });
  const order = await prisma.orderRequest.findFirst({ where, select: sellerOrder });
  if (!order) throw new HttpError(404, "Request not found");
  if (!count) throw new HttpError(409, `This request is already ${order.status.replace("_", " ")}`);
  if (status === "confirmed" || status === "rejected" || status === "cancelled") {
    await addUpdateToConversation(id).catch((error: Error) => console.error("Order conversation update failed:", error.message));
  }
  void notifyShopperOfDecision(id);
  return order;
}

/** Lets a seller finish or revise the handoff on an order accepted before this flow existed. */
export async function updateOrderHandoff(id: string, shopId: string, sellerNote: string) {
  const where = { id, product: { shopId }, status: "confirmed" };
  const current = await prisma.orderRequest.findFirst({ where, select: sellerOrder });
  if (!current) throw new HttpError(404, "Accepted request not found");
  const note = handoffNote(sellerNote);
  if (current.sellerNote === note) return current;
  const { count } = await prisma.orderRequest.updateMany({ where, data: { sellerNote: note } });
  if (!count) throw new HttpError(409, "This request changed while the handoff was being saved");
  await addUpdateToConversation(id).catch((error: Error) => console.error("Order conversation update failed:", error.message));
  void notifyShopperOfDecision(id);
  return prisma.orderRequest.findFirstOrThrow({ where, select: sellerOrder });
}
