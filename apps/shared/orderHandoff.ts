import { t } from "./i18n";

export type HandoffMethod = "pickup" | "delivery";
export type PaymentMethod = "cashPickup" | "cashDelivery" | "bankTransfer" | "mobileMoney";

export const defaultPayment = (method: HandoffMethod): PaymentMethod => method === "pickup" ? "cashPickup" : "cashDelivery";

export function paymentOptions(method: HandoffMethod) {
  const cash = defaultPayment(method);
  return [
    { value: cash, label: t(`s.ord.${cash}`) },
    { value: "bankTransfer" as const, label: t("s.ord.bankTransfer") },
    { value: "mobileMoney" as const, label: t("s.ord.mobileMoney") },
  ];
}

export function orderHandoff(method: HandoffMethod, payment: PaymentMethod, details: string) {
  return `${t("s.ord.method")}: ${t(method === "pickup" ? "s.ord.pickup" : "s.ord.delivery")}. ${t("s.ord.payment")}: ${t(`s.ord.${payment}`)}. ${details.trim()}`;
}
