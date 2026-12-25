import { Prisma } from "@prisma/client";
import { prisma } from "./db.js";
import { HttpError } from "./http.js";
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
  // The allowed starting statuses are part of the update, so two simultaneous decisions cannot both win.
  const { count } = await prisma.orderRequest.updateMany({
    where: { ...where, status: { in: SELLER_MOVES[status] } },
    data: { status, ...(sellerNote !== undefined ? { sellerNote } : {}) },
  });
  const order = await prisma.orderRequest.findFirst({ where, select: sellerOrder });
  if (!order) throw new HttpError(404, "Request not found");
  if (!count) throw new HttpError(409, `This request is already ${order.status.replace("_", " ")}`);
  void notifyShopperOfDecision(id);
  return order;
}
