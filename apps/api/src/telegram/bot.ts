import crypto from "node:crypto";
import { Prisma, type Shop } from "@prisma/client";
import { z } from "zod";
import { AiError, type AiProvider } from "../ai/provider.js";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { answerEscalation, saveAnswer, skipSaving } from "../escalations.js";
import { HttpError } from "../http.js";
import { asLanguage, t, UI_LANGUAGES, type Language } from "../i18n.js";
import { createLinkToken, useLinkToken } from "../links.js";
import { decideOrder } from "../orders.js";
import { telegram, type Button, type SendOptions } from "./client.js";
import { channelPost, importPost } from "./channel.js";
import { openApp } from "./notify.js";
import { describeDraft, missing, publishDraft, readPhoto, type Draft } from "./snap.js";

const person = z.object({ id: z.number(), first_name: z.string().default(""), language_code: z.string().optional() });
const messageSchema = z.object({
  message_id: z.number(),
  from: person.optional(),
  chat: z.object({ id: z.number(), type: z.string() }),
  text: z.string().optional(),
  caption: z.string().optional(),
  photo: z.array(z.object({ file_id: z.string(), file_size: z.number().optional() })).optional(),
  reply_to_message: z.object({ message_id: z.number() }).optional(),
  // Written by Telegram, not by the sender. For a channel post it names the channel and the post.
  forward_origin: z.object({ type: z.string(), chat: z.object({ id: z.number() }).optional(), message_id: z.number().optional(), date: z.number() }).optional(),
});
const updateSchema = z.object({
  update_id: z.number(),
  message: messageSchema.optional(),
  channel_post: channelPost.optional(),
  edited_channel_post: channelPost.optional(),
  callback_query: z.object({ id: z.string(), from: person, data: z.string().optional(), message: z.object({ message_id: z.number() }).optional() }).optional(),
});
type Message = z.output<typeof messageSchema>;
export const UPDATES = ["message", "callback_query", "channel_post", "edited_channel_post"];

/** Used when TELEGRAM_WEBHOOK_SECRET is not set, so the webhook is never open. */
export const webhookSecret = () => env.webhookSecret || crypto.createHash("sha256").update(`webhook:${env.botToken}`).digest("hex");

export function secretMatches(given: string | undefined) {
  const expected = Buffer.from(webhookSecret());
  const actual = Buffer.from(given ?? "");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Handles each update once. Telegram sends the same update again when it thinks it was missed. */
export async function handleUpdate(provider: AiProvider | null, raw: unknown) {
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) return;
  const update = parsed.data;
  try {
    await prisma.telegramUpdate.create({ data: { id: update.update_id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
    throw error;
  }
  try {
    if (update.callback_query) await onButton(provider, update.callback_query);
    else if (update.channel_post ?? update.edited_channel_post) await importPost(provider, (update.channel_post ?? update.edited_channel_post)!);
    else if (update.message?.from && update.message.chat.type === "private") await onMessage(provider, update.message, update.message.from);
  } catch (error) {
    console.error("Telegram update failed:", (error as Error).message);
  }
}

const send = (chatId: number, text: string, options?: SendOptions) => telegram.client!.send(chatId, text, options);
const shopOf = (userId: number) => prisma.shop.findUnique({ where: { ownerTelegramId: String(userId) } });

const asUiLanguage = (value: string | null | undefined): Language => UI_LANGUAGES.find((language) => language === value) ?? "en";

async function languageOf(user: z.output<typeof person>, shop: Shop | null): Promise<Language> {
  if (shop) return asLanguage(shop.ownerLanguage);
  const saved = await prisma.telegramUser.findUnique({ where: { id: String(user.id) } });
  // Telegram's own setting is only a first guess, limited to the active languages.
  return asUiLanguage(saved?.language ?? user.language_code?.slice(0, 2));
}

const languageButton = (code: Language) => ({ text: t(code, "language.name"), callback_data: `lang:${code}` });
const languageButtons: Button[][] = [UI_LANGUAGES.map(languageButton)];

/** Buying and selling, one tap each. Someone who has a shop goes to it, everyone else can open one. */
const menu = (language: Language, shop: Shop | null): Button[][] => [
  ...(openApp(language) ?? []),
  ...(openApp(language, "?sell", shop ? "sell.seeShop" : "bot.sell") ?? []),
];

async function onMessage(provider: AiProvider | null, message: Message, user: z.output<typeof person>) {
  const chat = message.chat.id;
  const shop = await shopOf(user.id);
  const language = await languageOf(user, shop);
  const text = (message.text ?? "").trim();

  const connect = text.match(/^\/start connect_([\w-]+)$/);
  if (connect) {
    const shopId = await useLinkToken(connect[1], "connect");
    if (!shopId) return void (await send(chat, t(language, "bot.linkExpired")));
    // One Telegram account answers for one shop, so an earlier connection is released.
    const telegramUserId = String(user.id);
    const [, , connected] = await prisma.$transaction([
      prisma.shopMember.deleteMany({ where: { OR: [{ telegramUserId }, { shopId, role: "owner" }] } }),
      prisma.shop.updateMany({ where: { ownerTelegramId: String(user.id) }, data: { ownerTelegramId: null } }),
      prisma.shop.update({ where: { id: shopId }, data: { ownerTelegramId: telegramUserId } }),
      prisma.shopMember.create({ data: { telegramUserId, shopId } }),
    ]);
    return void (await send(chat, t(asLanguage(connected.ownerLanguage), "bot.connected", { shop: connected.name }), { buttons: languageButtons }));
  }
  const shared = text.match(/^\/start p_(\w+)$/);
  if (shared) {
    const product = await prisma.product.findFirst({ where: { id: shared[1], archivedAt: null }, include: { shop: true } });
    if (product) return void (await send(chat, `${product.name}\n${product.priceEtb.toLocaleString("en-US")} ETB\n${product.shop.name}`, { buttons: openApp(language, `?product=${product.id}`) }));
  }
  if (text.startsWith("/start")) {
    return void (await send(chat, shop ? t(language, "bot.ownerHelp", { shop: shop.name }) : t(language, "bot.welcome"), { buttons: [...menu(language, shop), ...languageButtons] }));
  }
  if (text === "/sell") return void (await send(chat, shop ? t(language, "bot.ownerHelp", { shop: shop.name }) : t(language, "sell.intro"), { buttons: openApp(language, "?sell", shop ? "sell.seeShop" : "bot.sell") }));
  if (text === "/language") return void (await send(chat, t(language, "bot.chooseLanguage"), { buttons: languageButtons }));
  if (!shop) return void (await send(chat, t(language, "bot.welcome"), { buttons: menu(language, null) }));

  if (text === "/login") {
    if (!env.sellerUrl) return void (await send(chat, t(language, "bot.noAddress")));
    return void (await send(chat, t(language, "bot.login", { link: `${env.sellerUrl}#login/${await createLinkToken(shop.id, "login")}` })));
  }
  const origin = message.forward_origin;
  if (origin?.type === "channel" && origin.chat && origin.message_id) {
    const own = await prisma.shopChannel.findUnique({ where: { shopId: shop.id } });
    if (own?.channelId === String(origin.chat.id)) {
      const { text: body, caption, photo } = message;
      return onOlderPost(provider, { message_id: origin.message_id, date: origin.date, chat: origin.chat, text: body, caption, photo }, chat, shop.id, language);
    }
  }
  if (message.photo?.length) return onPhoto(provider, message, shop, language);

  const repliedTo = message.reply_to_message?.message_id;
  if (repliedTo && text) {
    const question = await prisma.escalation.findFirst({ where: { telegramMessageId: repliedTo, conversation: { shopId: shop.id } } });
    if (question) return onAnswer(provider, question.id, text.slice(0, 1000), chat, shop, language);
    const draft = await prisma.listingDraft.findFirst({ where: { telegramMessageId: repliedTo, shopId: shop.id, status: "open" } });
    if (draft) return draftListing(provider, { chat, shop, language, fileId: draft.photoFileId, caption: `${draft.caption}\n${text}`.trim(), draftId: draft.id });
  }
  await send(chat, t(language, "bot.ownerHelp", { shop: shop.name }), { buttons: menu(language, shop) });
}

const batches = new Map<string, { reading: number; added: number }>();
/** Long enough for the rest of a bunch to arrive. */
const BATCH_MS = 1500;

/** Telegram never shows a bot what was posted before it joined, so the owner forwards those posts. One answer covers the whole bunch. */
async function onOlderPost(provider: AiProvider | null, post: z.output<typeof channelPost>, chat: number, shopId: string, language: Language) {
  const batch = batches.get(shopId) ?? { reading: 0, added: 0 };
  batches.set(shopId, batch);
  batch.reading++;
  try {
    if (await importPost(provider, post, true)) batch.added++;
  } finally {
    await new Promise((resolve) => setTimeout(resolve, BATCH_MS));
    batch.reading--;
  }
  if (batch.reading) return;
  batches.delete(shopId);
  await send(chat, batch.added ? t(language, "bot.forwarded", { n: batch.added }) : t(language, "bot.forwardedNone"), { buttons: openApp(language, "?sell=channel") });
}

async function onAnswer(provider: AiProvider | null, id: string, text: string, chat: number, shop: Shop, language: Language) {
  try {
    await answerEscalation(provider, id, shop.id, text);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return void (await send(chat, t(language, "bot.alreadyAnswered")));
  }
  await send(chat, t(language, "bot.answerSent"), {
    buttons: [
      [
        { text: t(language, "bot.save"), callback_data: `save:${id}` },
        { text: t(language, "bot.dontSave"), callback_data: `skip:${id}` },
      ],
    ],
  });
}

async function onPhoto(provider: AiProvider | null, message: Message, shop: Shop, language: Language) {
  // Telegram offers several sizes, smallest first. The largest under 5 MB is the most readable.
  const photo = message.photo!.filter((size) => (size.file_size ?? 0) <= 5 * 1024 * 1024).at(-1);
  if (!photo) return void (await send(message.chat.id, t(language, "bot.photoFailed")));
  await draftListing(provider, { chat: message.chat.id, shop, language, fileId: photo.file_id, caption: (message.caption ?? "").slice(0, 1000), draftId: null });
}

async function draftListing(
  provider: AiProvider | null,
  { chat, shop, language, fileId, caption, draftId }: { chat: number; shop: Shop; language: Language; fileId: string; caption: string; draftId: string | null },
) {
  void telegram.client!.call("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => {});
  let draft: Draft;
  try {
    draft = await readPhoto(provider, await telegram.client!.download(fileId), caption);
  } catch (error) {
    console.error("Photo listing failed:", (error as Error).message);
    return void (await send(chat, t(language, "bot.photoFailed")));
  }
  if (!draft.isProduct) return void (await send(chat, t(language, "bot.notAProduct")));
  const row = draftId
    ? await prisma.listingDraft.update({ where: { id: draftId }, data: { data: draft, caption } })
    : await prisma.listingDraft.create({ data: { shopId: shop.id, data: draft, caption, photoFileId: fileId } });
  const cancel = { text: t(language, "bot.cancel"), callback_data: `drop:${row.id}` };
  const sent = await send(chat, describeDraft(draft, language), {
    buttons: [missing(draft).length ? [cancel] : [{ text: t(language, "bot.confirm"), callback_data: `publish:${row.id}` }, cancel]],
  });
  await prisma.listingDraft.update({ where: { id: row.id }, data: { telegramMessageId: sent.message_id } });
}

async function onButton(provider: AiProvider | null, query: { id: string; from: z.output<typeof person>; data?: string }) {
  // Stops the button's spinner. The result arrives as a message.
  void telegram.client!.call("answerCallbackQuery", { callback_query_id: query.id }).catch(() => {});
  const chat = query.from.id;
  const [action, ...rest] = (query.data ?? "").split(":");
  const shop = await shopOf(query.from.id);

  if (action === "lang") {
    const chosen = asUiLanguage(rest[0]);
    await prisma.telegramUser.upsert({ where: { id: String(chat) }, create: { id: String(chat), language: chosen }, update: { language: chosen } });
    if (shop) await prisma.shop.update({ where: { id: shop.id }, data: { ownerLanguage: chosen } });
    return void (await send(chat, shop ? t(chosen, "bot.ownerHelp", { shop: shop.name }) : t(chosen, "bot.welcome"), { buttons: menu(chosen, shop) }));
  }
  // Everything below acts on a shop, and only on the shop this account is connected to.
  if (!shop) return;
  const language = asLanguage(shop.ownerLanguage);
  try {
    if (action === "save") {
      const result = await saveAnswer(provider, rest[0], shop.id);
      await send(chat, t(language, result === "saved" ? "bot.saved" : result === "price" ? "bot.notSavedPrice" : "bot.notSavedPersonal"));
    } else if (action === "skip") {
      await skipSaving(rest[0], shop.id);
      await send(chat, t(language, "bot.notSaved"));
    } else if (action === "order" && (rest[0] === "confirmed" || rest[0] === "rejected")) {
      await decideOrder(rest[1], shop.id, rest[0]);
      await send(chat, t(language, rest[0] === "confirmed" ? "bot.youAccepted" : "bot.youRejected"));
    } else if (action === "publish") {
      const product = await publishDraft(rest[0], shop.id);
      if (product) await send(chat, t(language, "bot.published", { product: product.name }));
    } else if (action === "drop") {
      await prisma.listingDraft.updateMany({ where: { id: rest[0], shopId: shop.id, status: "open" }, data: { status: "cancelled" } });
      await send(chat, t(language, "bot.draftCancelled"));
    }
  } catch (error) {
    if (!(error instanceof HttpError) && !(error instanceof AiError)) throw error;
    await send(
      chat,
      t(language, action === "order" && error instanceof HttpError && error.status === 422 ? "bot.orderPlanRequired" : error instanceof HttpError && error.status === 409 ? "bot.alreadyDone" : "bot.tryAgain"),
      action === "order" && error instanceof HttpError && error.status === 422 ? { buttons: openApp(language, "?sell=orders", "s.nav.orders") } : undefined,
    );
  }
}

/** Asks Telegram for updates instead of receiving them, for running without a public address. */
export async function startPolling(provider: AiProvider | null) {
  let offset = 0;
  for (;;) {
    try {
      const updates = await telegram.client!.call<{ update_id: number }[]>("getUpdates", { offset, timeout: 25, allowed_updates: UPDATES }, 35_000);
      for (const update of updates) {
        offset = update.update_id + 1;
        void handleUpdate(provider, update);
      }
    } catch (error) {
      console.error((error as Error).message);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}
