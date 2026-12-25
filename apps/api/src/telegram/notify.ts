import { prisma } from "../db.js";
import { env } from "../env.js";
import { asLanguage, guessLanguage, t, type Language } from "../i18n.js";
import { telegram, type Button } from "./client.js";

const etb = (amount: number) => `${amount.toLocaleString("en-US")} ETB`;

/** Messages are a courtesy: everything is also in the dashboard, so a failure is logged and never breaks the caller. */
async function quietly(what: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    console.error(`${what} was not sent:`, (error as Error).message);
  }
}

export const notifyOwnerOfQuestion = (escalationId: string) =>
  quietly("Owner question", async () => {
    const row = await prisma.escalation.findUniqueOrThrow({
      where: { id: escalationId },
      include: { product: true, conversation: { include: { shop: true, product: true } } },
    });
    const { shop, shopperName, product } = row.conversation;
    if (!telegram.client || !shop.ownerTelegramId) return;
    const language = asLanguage(shop.ownerLanguage);
    const about = row.product ?? product;
    const lines = [
      t(language, "bot.question", { customer: shopperName ?? "", product: `${about.name}, ${etb(about.priceEtb)}` }),
      "",
      row.question,
      // The customer's own words are always shown, so nothing is lost in translation.
      ...(row.customerText !== row.question ? ["", `${t(language, "bot.customerWrote")} “${row.customerText}”`] : []),
      "",
      t(language, "bot.replyHint"),
    ];
    const message = await telegram.client.send(shop.ownerTelegramId, lines.join("\n"), { forceReply: true });
    await prisma.escalation.update({ where: { id: escalationId }, data: { telegramMessageId: message.message_id } });
  });

export const notifyOwnerOfOrder = (orderId: string) =>
  quietly("Order notice", async () => {
    const order = await prisma.orderRequest.findUniqueOrThrow({ where: { id: orderId }, include: { product: { include: { shop: true } } } });
    const { shop } = order.product;
    if (!telegram.client || !shop.ownerTelegramId) return;
    const language = asLanguage(shop.ownerLanguage);
    const text = t(language, "bot.order", {
      customer: order.shopperName ?? "",
      quantity: order.quantity,
      product: order.product.name,
      total: etb((order.priceEtb ?? order.product.priceEtb) * order.quantity),
    });
    const agreed = order.listedPriceEtb === null ? "" : `\n${t(language, "s.ord.negotiated", { price: etb(order.listedPriceEtb) })}`;
    await telegram.client.send(shop.ownerTelegramId, `${text}${agreed}${order.message ? `\n\n“${order.message}”` : ""}`, {
      buttons: [
        ...(openApp(language, "?sell=orders", "s.nav.orders") ?? []),
        [
          { text: t(language, "bot.reject"), callback_data: `order:rejected:${order.id}` },
        ],
      ],
    });
  });

/** `place` is where the app opens: "?sell" or "?product=<id>". */
export const openApp = (language: Language, place = "", label = "bot.openApp"): Button[][] | undefined =>
  env.appUrl.startsWith("https://") ? [[{ text: t(language, label), web_app: { url: `${env.appUrl}/${place}` } }]] : undefined;

export const notifyOwnerOfImport = (candidateId: string) =>
  quietly("Import notice", async () => {
    const { shop, text } = await prisma.importCandidate.findUniqueOrThrow({ where: { id: candidateId }, include: { shop: true } });
    if (!telegram.client || !shop.ownerTelegramId) return;
    const language = asLanguage(shop.ownerLanguage);
    await telegram.client.send(shop.ownerTelegramId, `${t(language, "bot.import")}\n\n${text.slice(0, 200)}`, { buttons: openApp(language, "?sell=channel") });
  });

/** Tells the shopper about a reply. Telegram refuses if they never allowed messages, which is fine. */
export const notifyShopper = (conversationId: string, text: string) =>
  quietly("Shopper notice", async () => {
    const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, include: { shop: { select: { name: true } } } });
    if (!telegram.client || !/^\d+$/.test(row.telegramUserId)) return;
    const chosen = (await prisma.telegramUser.findUnique({ where: { id: row.telegramUserId } }))?.language;
    await telegram.client.send(row.telegramUserId, `${row.shop.name}:\n${text}`, { buttons: openApp(chosen ? asLanguage(chosen) : guessLanguage(text)) });
  });

export const notifyShopperOfDecision = (orderId: string) =>
  quietly("Order decision", async () => {
    const order = await prisma.orderRequest.findUniqueOrThrow({ where: { id: orderId }, include: { product: { include: { shop: { select: { name: true } } } } } });
    if (!telegram.client || !/^\d+$/.test(order.telegramUserId) || !["confirmed", "rejected", "cancelled"].includes(order.status)) return;
    const language = asLanguage((await prisma.telegramUser.findUnique({ where: { id: order.telegramUserId } }))?.language);
    const text = t(language, order.status === "confirmed" ? "bot.orderAccepted" : order.status === "cancelled" ? "bot.orderCancelled" : "bot.orderRejected", { shop: order.product.shop.name, product: order.product.name });
    const nextSteps = order.status === "confirmed" ? order.sellerNote || t(language, "activity.confirmed") : order.sellerNote;
    await telegram.client.send(order.telegramUserId, nextSteps ? `${text}\n\n“${nextSteps}”` : text, { buttons: openApp(language, "?activity=requests", "activity.requests") });
  });
