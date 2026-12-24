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
