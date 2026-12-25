import { describe as describeListing, findByIds } from "../src/ai/catalogue.js";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiProvider } from "../src/ai/provider.js";
import { createApp } from "../src/app.js";
import { decide } from "../src/bargain.js";
import { prisma } from "../src/db.js";
import { hashPassword } from "../src/identity.js";
import { retry } from "../src/ai/indexing.js";
import { search } from "../src/ai/voyage.js";
import { telegram, type SendOptions } from "../src/telegram/client.js";
import { parsePage, web } from "../src/telegram/publicPage.js";

if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a throwaway database to run the API tests");

const generateJson = vi.fn<AiProvider["generateJson"]>();
const chat = vi.fn<AiProvider["chat"]>();
const sent: { chatId: string; text: string; options?: SendOptions; id: number }[] = [];

/** Queues the agent's next steps: a string is a reply, an array is tool calls. */
type AgentStep = string | [name: string, args: Record<string, unknown>][];
const agentSteps = (...steps: AgentStep[]) =>
  steps.forEach((step) =>
    chat.mockResolvedValueOnce({
      content: { role: "model", parts: [{ text: "step", thoughtSignature: "signature" }] },
      text: "Loose text that must never be sent",
      calls: typeof step === "string" ? [{ name: "send_reply", args: { text: step } }] : step.map(([name, args]) => ({ name, args })),
      tokens: 10,
    }),
  );
const aiAnswers = (...answers: object[]) => answers.forEach((answer) => generateJson.mockResolvedValueOnce(JSON.stringify(answer)));

let server: Server;
let base: string;
let shopA: string;
let shopB: string;
let laptop: string;
let soldOut: string;
let otherShopLaptop: string;

type Options = { as?: string; cookie?: string; body?: unknown; method?: string; headers?: Record<string, string> };

function signedInitData(id: number, name: string, token = "1:test") {
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: name }) });
  const text = [...params].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, value]) => `${key}=${value}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  params.set("hash", crypto.createHmac("sha256", secret).update(text).digest("hex"));
  return params.toString();
}

async function call(path: string, { as, cookie, body, method, headers }: Options = {}) {
  const response = await fetch(`${base}${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(as ? { Authorization: `tma ${as}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text, headers: response.headers };
}

async function login(email: string) {
  const { status, headers } = await call("/seller/login", { body: { email, password: "correct horse" } });
  expect(status).toBe(200);
  return headers.get("set-cookie")!.split(";")[0];
}

const hana = signedInitData(7, "Hana");
const dawit = signedInitData(8, "Dawit");
let sellerA: string;
let sellerB: string;

beforeAll(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  telegram.client = {
    send: async (chatId, text, options) => {
      sent.push({ chatId: String(chatId), text, options, id: sent.length + 1 });
      return { message_id: sent.length };
    },
    call: async () => true as never,
    botUsername: async () => "test_bot",
    download: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  };
  server = createApp({ generateJson, chat }).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  await prisma.$executeRaw`TRUNCATE "Shop", "Seller", "SellerSession", "Product", "OrderRequest", "Conversation", "Message", "Knowledge", "TelegramUpdate", "TelegramUser", "SearchLog", "LinkToken", "ListingDraft", "ShopMember", "ShopChannel", "ImportCandidate" CASCADE`;
  const passwordHash = await hashPassword("correct horse");
  const makeShop = (name: string, email: string, deliveryPolicy: string | null) =>
    prisma.shop.create({ data: { name, deliveryPolicy, sellers: { create: { email, passwordHash } } } });
  shopA = (await makeShop("Shop A", "a@example.com", "Delivery costs 200 ETB")).id;
  shopB = (await makeShop("Shop B", "b@example.com", null)).id;
  const make = async (shopId: string, name: string, priceEtb: number, available: boolean | null, ramGb = 16) =>
    (await prisma.product.create({ data: { shopId, name, brand: "Dell", model: name, category: "Laptop", priceEtb, condition: "used", available, specs: { ramGb } } })).id;
  laptop = await make(shopA, "Latitude", 45000, true);
  soldOut = await make(shopA, "Precision", 30000, false);
  otherShopLaptop = await make(shopB, "Latitude", 47000, null);
  await make(shopB, "Latitude", 52000, true);
  sellerA = await login("a@example.com");
  sellerB = await login("b@example.com");
});

beforeEach(async () => {
  generateJson.mockReset();
  chat.mockReset();
  sent.length = 0;
  search.models = null;
  await prisma.knowledge.deleteMany();
  await prisma.telegramUser.deleteMany();
  await prisma.orderRequest.deleteMany();
  await prisma.conversation.deleteMany();
});

afterAll(async () => {
  server.close();
  await prisma.$disconnect();
});

describe("catalogue", () => {
  it("searches several words and accepts a very large price limit", async () => {
    expect((await call("/products?q=dell%20precision")).body).toHaveLength(1);
    expect((await call("/products?maxPrice=99999999999")).status).toBe(200);
    expect((await call("/products?maxPrice=abc")).status).toBe(400);
  });

  it("only gives statistics for enough comparable listings", async () => {
    // The product itself is not evidence for its own price, so two others are not enough.
    expect((await call(`/products/${laptop}/insights`)).body).toMatchObject({ count: 2, confidence: "none", stats: null });
    const extra = await Promise.all([49000, 49000, 50000].map((priceEtb) => prisma.product.create({ data: { shopId: shopB, name: "Latitude", brand: "dell", model: "Latitude", category: "Laptop", priceEtb, condition: "used", available: true, specs: { ramGb: 16 } } })));
    // Four offers, all from one shop, are one opinion. The repeated 49,000 counts once.
    expect((await call(`/products/${laptop}/insights`)).body).toMatchObject({ count: 4, shopCount: 1, confidence: "none", stats: null });
    const shopC = await prisma.shop.create({ data: { name: "Shop C" } });
    const listing = { shopId: shopC.id, name: "Latitude", brand: "Dell", model: "Latitude", category: "Laptop", condition: "used", available: true, specs: { ramGb: 16 } };
    const old = new Date(Date.now() - 60 * 86_400_000);
    await prisma.product.createMany({
      data: [
        { ...listing, priceEtb: 48000 },
        { ...listing, priceEtb: 480 }, // a typing error
        { ...listing, priceEtb: 20000, confirmedAt: old },
        { ...listing, priceEtb: 21000, isSample: true },
      ],
    });
    expect((await call(`/products/${laptop}/insights`)).body).toMatchObject({ count: 5, shopCount: 2, confidence: "good", match: "same_condition", includesSample: false, stats: { lowest: 47000, highest: 52000, median: 49000 } });
    await prisma.product.deleteMany({ where: { OR: [{ id: { in: extra.map((row) => row.id) } }, { shopId: shopC.id }] } });
    expect((await call(`/products/${soldOut}/insights`)).body.stats).toBeNull();
    expect((await call("/price-ranges")).body).toMatchObject([{ productId: laptop, count: 3, lowest: 45000, highest: 52000 }]);
  });
});

describe("shopping assistant", () => {
  const needs = { category: "Laptop", unlistedProduct: null, brand: null, minPriceEtb: null, maxPriceEtb: 50000, minRamGb: null, minStorageGb: null, condition: null, keywords: [], cheapestFirst: false, queryEnglish: "laptop" };

  it("gives the model only available, in-budget listings and returns its picks", async () => {
    aiAnswers(needs, { reply: "This one is 45,000 ETB.", recommendations: [{ productId: laptop, reason: "Fits your budget.", tradeOff: null }], followUps: [] });
    const { body } = await call("/assistant", { body: { message: "laptop under 50000" } });
    expect(body).toMatchObject({ mode: "ai", recommendations: [{ product: { id: laptop } }] });
    const listings = JSON.parse(generateJson.mock.calls[1][0].input).listings.map((listing: { id: string }) => listing.id);
    expect(listings.sort()).toEqual([laptop, otherShopLaptop].sort());
  });

  it("finds an item by its name when its shop filed it under a wider category", async () => {
    const item = { shopId: shopA, brand: null, model: null, condition: "new", available: true, specs: {} };
    const make = (name: string, category: string) => prisma.product.create({ data: { ...item, name, category, priceEtb: 5900 } });
    const made = await Promise.all([make("Black abaya", "Clothing"), make("White dress", "Abaya"), make("Red scarf", "Clothing")]);
    aiAnswers({ ...needs, category: "Abaya", queryEnglish: "black abaya" }, { reply: "Here.", recommendations: [], followUps: [] });
    await call("/assistant", { body: { message: "black abaya" } });
    const listings = JSON.parse(generateJson.mock.calls[1][0].input).listings.map((listing: { id: string }) => listing.id);
    expect(listings.sort()).toEqual([made[0].id, made[1].id].sort());
    await prisma.product.deleteMany({ where: { id: { in: made.map((product) => product.id) } } });
  });

  it("chats without searching, and answers about shown products from those alone", async () => {
    aiAnswers({ ...needs, intent: "chat", language: "en" }, { reply: "Hello! What do you need?", recommendations: [], followUps: [] });
    expect((await call("/assistant", { body: { message: "hi" } })).body).toMatchObject({ mode: "ai", reply: "Hello! What do you need?", recommendations: [] });
    expect(JSON.parse(generateJson.mock.calls[1][0].input)).toMatchObject({ listings: [], replyLanguage: "English" });

    generateJson.mockClear();
    aiAnswers({ ...needs, intent: "about_shown", language: "om" }, { reply: "Isa kana.", recommendations: [{ productId: laptop, reason: "Gaarii.", tradeOff: null }], followUps: [] });
    const { body } = await call("/assistant", { body: { message: "isa kamtu caala?", shownProductIds: [laptop] } });
    expect(body.recommendations).toEqual([]);
    const asked = JSON.parse(generateJson.mock.calls[1][0].input);
    expect(asked.listings.map((listing: { id: string }) => listing.id)).toEqual([laptop]);
    expect(asked.replyLanguage).toBe("Afaan Oromo");
  });

  it("never returns unknown products or invented prices as an AI answer", async () => {
    const invented = { reply: "Only 20,000 ETB.", recommendations: [], followUps: [] };
    const unknown = { reply: "Try this.", recommendations: [{ productId: "made-up", reason: "Good.", tradeOff: null }], followUps: [] };
    aiAnswers(needs, unknown, invented);
    const { body } = await call("/assistant", { body: { message: "laptop under 50000" } });
    expect(body.mode).toBe("fallback");
    expect(body.reply).toContain("AI assistant is unavailable");
    expect(body.recommendations.every((item: { reason: unknown }) => item.reason === null)).toBe(true);
  });

  it("says which conditions nothing matched", async () => {
    aiAnswers({ ...needs, maxPriceEtb: 1000 }, { reply: "Nothing matched your budget.", recommendations: [], followUps: [] });
    expect((await call("/assistant", { body: { message: "laptop under 1000" } })).body.relaxed).toEqual(["budget"]);
  });

  it("reports AI failure on comparison instead of making one up", async () => {
    generateJson.mockRejectedValue(new Error("down"));
    expect((await call("/compare", { body: { productIds: [laptop, otherShopLaptop] } })).status).toBe(503);
  });
});

describe("order requests", () => {
  const request = (as: string, productId = laptop) => call("/orders", { as, body: { productId, quantity: 2, message: "Is Friday fine?" } });

  it("goes from shopper to seller and back", async () => {
    const created = await request(hana);
    expect(created).toMatchObject({ status: 201, body: { status: "pending", priceEtb: 45000, quantity: 2 } });

    const inbox = await call("/seller/orders", { cookie: sellerA });
    expect(inbox.body).toMatchObject([{ id: created.body.id, shopperName: "Hana", message: "Is Friday fine?" }]);

    const path = `/seller/orders/${created.body.id}`;
    expect((await call(path, { cookie: sellerA, method: "PATCH", body: { status: "confirmed" } })).status).toBe(422);
    const plan = "Pickup at Bole on Friday after 10:00. Pay cash at pickup.";
    const decided = await call(path, { cookie: sellerA, method: "PATCH", body: { status: "confirmed", sellerNote: plan } });
    expect(decided.status).toBe(200);
    expect((await call("/orders", { as: hana })).body).toMatchObject([{ status: "confirmed", sellerNote: plan }]);

    // An older accepted request may have no next-step note yet.
    await prisma.orderRequest.update({ where: { id: created.body.id }, data: { sellerNote: null } });
    const revised = "Delivery to Bole on Saturday for 200 ETB. Pay cash on delivery.";
    expect((await call(`${path}/handoff`, { cookie: sellerA, method: "PATCH", body: { sellerNote: revised } })).body.sellerNote).toBe(revised);
    expect((await call("/orders", { as: hana })).body[0].sellerNote).toBe(revised);

    expect((await call(path, { cookie: sellerA, method: "PATCH", body: { status: "rejected" } })).status).toBe(409);
    expect((await call(`/orders/${created.body.id}/cancel`, { as: hana, method: "POST" })).status).toBe(409);
    expect((await call(path, { cookie: sellerA, method: "PATCH", body: { status: "cancelled", sellerNote: "Unable to deliver after all." } })).status).toBe(200);
    expect((await call("/orders", { as: hana })).body[0]).toMatchObject({ status: "cancelled", sellerNote: "Unable to deliver after all." });
  });

  it("gives the agent the accepted order and prevents a duplicate when the shopper asks what is next", async () => {
    const created = await request(hana);
    const plan = "Pickup at Bole tomorrow afternoon. Pay cash when you collect it.";
    await call(`/seller/orders/${created.body.id}`, { cookie: sellerA, method: "PATCH", body: { status: "confirmed", sellerNote: plan } });
    agentSteps(
      [["create_order_request", { product_id: laptop, qty: 2, note: null }]],
      "Your request is confirmed. Pickup at Bole tomorrow afternoon; pay cash when you collect it.",
    );
    const thread = await call("/conversations", { as: hana, body: { productId: laptop, text: "so now?" } });
    expect(thread.status).toBe(201);
    expect(JSON.stringify(chat.mock.calls[0]?.[0].contents)).toContain(plan);
    expect(thread.body.messages.at(-1).text).toContain("Pickup at Bole");
    expect(await prisma.orderRequest.count({ where: { telegramUserId: "7", productId: laptop } })).toBe(1);
  });

  it("puts the seller's handoff into the existing shopper conversation", async () => {
    agentSteps("This laptop is listed at 45,000 ETB.");
    const thread = await call("/conversations", { as: hana, body: { productId: laptop, text: "What is the price?" } });
    const order = await request(hana);
    const plan = "Delivery to Bole tomorrow. Pay cash when it arrives.";
    await call(`/seller/orders/${order.body.id}`, { cookie: sellerA, method: "PATCH", body: { status: "confirmed", sellerNote: plan } });
    const updated = await call(`/conversations/${thread.body.id}`, { as: hana });
    expect(updated.body.messages.at(-1)).toMatchObject({ role: "system" });
    expect(updated.body.messages.at(-1).text).toContain(plan);
  });

  it("requires a verified shopper", async () => {
    expect((await call("/orders", { body: { productId: laptop } })).status).toBe(401);
    expect((await request(signedInitData(7, "Hana", "2:forged"))).status).toBe(401);
    expect((await call("/orders", { headers: { "X-Demo-Shopper": "browser-123" } })).status).toBe(401);
  });

  it("refuses unavailable products, bad quantities and duplicates", async () => {
    expect((await request(hana, soldOut)).status).toBe(409);
    expect((await call("/orders", { as: hana, body: { productId: laptop, quantity: 0 } })).status).toBe(400);
    // A double tap: both requests arrive together.
    expect((await Promise.all([request(hana), request(hana)])).map((item) => item.status).sort()).toEqual([201, 409]);
    expect((await request(hana)).status).toBe(409);
    expect((await request(dawit)).status).toBe(201);
  });

  it("keeps shoppers apart", async () => {
    const { body } = await request(hana);
    expect((await call("/orders", { as: dawit })).body).toEqual([]);
    expect((await call(`/orders/${body.id}/cancel`, { as: dawit, method: "POST" })).status).toBe(404);
    expect((await call(`/orders/${body.id}/cancel`, { as: hana, method: "POST" })).body.status).toBe("cancelled");
  });
});

const ask = (text: string, as = hana, productId = laptop) => call("/conversations", { as, body: { productId, text } });
const latest = (thread: { messages: { role: string; text: string }[] }) => thread.messages.at(-1)!;
const toolResults = (turn: number) => JSON.stringify(chat.mock.calls[turn][0].contents);

describe("the seller agent", () => {
  it("answers from shop data and records what it did", async () => {
    agentSteps([["get_product", { product_id: laptop }]], "Delivery costs 200 ETB.");
    const { body } = await ask("How much is delivery?");
    expect(body).toMatchObject({ status: "ai", messages: [{ role: "shopper" }, { role: "agent", text: "Delivery costs 200 ETB.", escalated: false }] });
    const [thread] = (await call("/seller/conversations", { cookie: sellerA })).body;
    expect(thread.runs[0]).toMatchObject({ outcome: "replied", tokens: 20, steps: [{ type: "tool", tool: "get_product" }, { type: "decision" }] });
    // The model's own turn goes back unchanged, with its thought signature.
    expect(toolResults(1)).toContain("signature");
  });

  it("cannot read another shop's products, whatever the model asks for", async () => {
    agentSteps([["get_product", { product_id: otherShopLaptop }], ["compare_products", { product_ids: [laptop, otherShopLaptop] }]], [["search_catalog", { query: "laptop" }]], "Hello.");
    await ask("What do other shops have?");
    expect(toolResults(2)).not.toContain("47000");
    expect(toolResults(2)).toContain("No such product in this shop");
  });

  it("asks the owner once, resumes, and then answers the next customer alone", async () => {
    await prisma.shop.update({ where: { id: shopA }, data: { ownerTelegramId: "500" } });
    agentSteps([["search_shop_knowledge", { query: "charger" }]], [["ask_owner", { question: "Charger included?", product_id: laptop, reason: "Not in the listing" }]], "I have asked the owner.");
    const { body } = await ask("ከቻርጀር ጋር ነው?");
    expect(body.status).toBe("needs_seller");
    expect(sent[0]).toMatchObject({ chatId: "500", options: { forceReply: true } });
    expect(sent[0].text).toContain("Charger included?");
    expect(sent[0].text).toContain("ከቻርጀር ጋር ነው?");

    // The owner replies on Telegram. Telegram delivers the same update twice.
    agentSteps("አዎ፣ ከ65W ቻርጀር ጋር ነው።");
    const update = { update_id: 1, message: { message_id: 90, from: { id: 500, first_name: "Owner" }, chat: { id: 500, type: "private" }, text: "Yes, with a 65W charger", reply_to_message: { message_id: sent[0].id } } };
    const headers = { "X-Telegram-Bot-Api-Secret-Token": "hook-secret" };
    await call("/telegram/webhook", { body: update, headers });
    await call("/telegram/webhook", { body: update, headers });
    await vi.waitFor(() => expect(sent.some((item) => item.options?.buttons?.[0][0].callback_data?.startsWith("save:"))).toBe(true));
    const after = (await call(`/conversations/${body.id}`, { as: hana })).body;
    expect(after.status).toBe("ai");
    expect(after.messages.map((message: { role: string }) => message.role)).toEqual(["shopper", "agent", "agent"]);
    expect(latest(after).text).toContain("65W");
    // The shopper is told too.
    await vi.waitFor(() => expect(sent.some((item) => item.chatId === "7")).toBe(true));

    aiAnswers({ kind: "fact", scope: "product" });
    const save = sent.find((item) => item.options?.buttons?.[0][0].callback_data?.startsWith("save:"))!.options!.buttons![0][0].callback_data;
    await call("/telegram/webhook", { headers, body: { update_id: 2, callback_query: { id: "x", from: { id: 500, first_name: "Owner" }, data: save } } });
    await vi.waitFor(async () => expect(await prisma.knowledge.count()).toBe(1));

    chat.mockClear();
    sent.length = 0;
    agentSteps([["search_shop_knowledge", { query: "charger", product_id: laptop }]], "Yes, with a 65W charger.");
    const second = await ask("Does it come with a charger?", dawit);
    expect(second.body.status).toBe("ai");
    expect(toolResults(1)).toContain("Yes, with a 65W charger");
    expect(sent.filter((item) => item.chatId === "500")).toEqual([]);
    await prisma.shop.update({ where: { id: shopA }, data: { ownerTelegramId: null } });
  });

  it("does not use an answer about one product for another", async () => {
    await prisma.knowledge.create({ data: { shopId: shopA, productId: soldOut, question: "Charger?", answer: "SECRET-OTHER" } });
    await prisma.knowledge.create({ data: { shopId: shopB, question: "Charger?", answer: "SECRET-SHOP-B" } });
    await prisma.knowledge.create({ data: { shopId: shopA, productId: laptop, question: "In stock?", answer: "SECRET-EXPIRED", kind: "stock", expiresAt: new Date(Date.now() - 1000) } });
    agentSteps([["search_shop_knowledge", { query: "charger", product_id: laptop }]], "Hello.");
    await ask("Charger?");
    expect(toolResults(1)).not.toContain("SECRET");
  });

  it("never saves a price, and lets stock answers expire", async () => {
    const answer = async (question: string, reply: string) => {
      agentSteps([["ask_owner", { question, product_id: laptop, reason: "Owner decides" }]], "I have asked the owner.");
      const { body } = await ask(question);
      const [thread] = (await call("/seller/conversations", { cookie: sellerA })).body;
      const id = thread.escalations[0].id;
      agentSteps("The owner answered.");
      await call(`/seller/escalations/${id}/answer`, { cookie: sellerA, body: { text: reply } });
      return { id, thread: body.id };
    };
    const price = await answer("Any discount?", "OK, 43000 last price");
    expect((await call(`/seller/escalations/${price.id}/save`, { cookie: sellerA, body: { save: true } })).body.result).toBe("price");
    expect(await prisma.knowledge.count()).toBe(0);
    const stock = await answer("Is it there today?", "Yes, two left");
    aiAnswers({ kind: "stock", scope: "product" });
    expect((await call(`/seller/escalations/${stock.id}/save`, { cookie: sellerA, body: { save: true } })).body.result).toBe("saved");
    const row = await prisma.knowledge.findFirstOrThrow();
    expect(row.expiresAt!.getTime()).toBeLessThan(Date.now() + 25 * 60 * 60 * 1000);
    expect((await call(`/seller/escalations/${stock.id}/answer`, { cookie: sellerB, body: { text: "Hi" } })).status).toBe(404);
    expect((await call(`/seller/knowledge/${row.id}`, { cookie: sellerB, method: "DELETE" })).status).toBe(404);
  });

  it("writes to the owner in the owner's language", async () => {
    agentSteps(
      [["ask_owner", { question: "Laaptooppiin kun chaarjarii waliin dhufaa?", product_id: laptop, reason: "Hin beekamu" }]],
      [["ask_owner", { question: "Does it come with a charger?", product_id: laptop, reason: "Not in the listing" }]],
      "Abbaa suuqii gaafadheera.",
    );
    expect((await ask("Chaarjarii waliin dhufaa?")).body.status).toBe("needs_seller");
    expect(await prisma.escalation.findMany()).toMatchObject([{ question: "Does it come with a charger?" }]);
  });

  it("blocks a claim that unconfirmed stock is available", async () => {
    aiAnswers({ claims: true }, { claims: true });
    agentSteps("Yes, it is available now.", "It is in stock.");
    const { body } = await ask("Is it available?", hana, otherShopLaptop);
    expect(body.status).toBe("needs_seller");
    expect(JSON.stringify(body.messages)).not.toMatch(/available now|in stock/);
    const [thread] = (await call("/seller/conversations", { cookie: sellerB })).body;
    expect(thread.runs[0].steps.filter((step: { type: string }) => step.type === "blocked")).toHaveLength(2);
  });

  it("blocks an agreed price in any language, then passes the question on", async () => {
    agentSteps("Yes, 30,000 ETB is fine.", "እሺ፣ በ30 ሺህ ብር ይሁን።");
    const { body } = await ask("Will you take 30000?");
    expect(body.status).toBe("needs_seller");
    expect(latest(body).role).toBe("system");
    expect(JSON.stringify(body.messages)).not.toContain("ሺህ");
  });

  it("creates an order only after a yes in a later message, and only once", async () => {
    const order = ["create_order_request", { product_id: laptop, qty: 1 }] as [string, Record<string, unknown>];
    agentSteps([order, order], "One Latitude for 45,000 ETB. Shall I send the request?");
    const { body } = await ask("I want to buy it");
    expect(await prisma.orderRequest.count()).toBe(0);
    agentSteps([order, order], "Sent. The shop will answer soon.");
    await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "Yes" } });
    expect(await prisma.orderRequest.findMany()).toMatchObject([{ telegramUserId: "7", quantity: 1, priceEtb: 45000, status: "pending" }]);
  });

  it("stops after six steps and passes the question on", async () => {
    agentSteps(...Array.from({ length: 8 }, (): AgentStep => [["get_product", { product_id: laptop }]]));
    const { body } = await ask("Loop please");
    expect(chat).toHaveBeenCalledTimes(6);
    expect(body.status).toBe("needs_seller");
  });

  it("follows the language a shopper chose, even when the model is down", async () => {
    await call("/me", { as: hana, method: "PUT", body: { language: "om" } });
    chat.mockRejectedValue(new Error("down"));
    const { body } = await ask("Hello?");
    expect(latest(body)).toMatchObject({ role: "system", text: expect.stringContaining("Gargaaraan suuqii") });
    expect(body.status).toBe("needs_seller");
  });

  it("stays silent while the seller has taken over, and drops a late reply", async () => {
    agentSteps("First.");
    const { body } = await ask("Hi");
    chat.mockImplementationOnce(async () => {
      await call(`/seller/conversations/${body.id}/messages`, { cookie: sellerA, body: { text: "I am here." } });
      return { content: { role: "model", parts: [{ text: "x" }] }, text: "Too late.", calls: [], tokens: 1 };
    });
    const next = await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "Anyone?" } });
    expect(latest(next.body).text).toBe("I am here.");

    chat.mockClear();
    expect((await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "OK" } })).body.status).toBe("seller");
    expect(chat).not.toHaveBeenCalled();
    await call(`/seller/conversations/${body.id}`, { cookie: sellerA, method: "PATCH", body: { status: "ai" } });
    agentSteps("Happy to help.");
    expect((await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "Hello again" } })).body.status).toBe("ai");
  });

  it("does not call the model when the shop switched its agent off", async () => {
    await prisma.shop.update({ where: { id: shopA }, data: { agentEnabled: false } });
    expect((await ask("Hello?")).body.status).toBe("needs_seller");
    expect(chat).not.toHaveBeenCalled();
    await prisma.shop.update({ where: { id: shopA }, data: { agentEnabled: true } });
  });
});

describe("bargaining for the seller", () => {
  const LIMIT = 40123;
  // A new shopper for each test, because messages are limited per person.
  let buyerId = 900;
  let buyer: string;
  const offer = (offer_etb: number | null): AgentStep => [["check_offer", { product_id: laptop, offer_etb }]];
  const order = (): AgentStep => [["create_order_request", { product_id: laptop, qty: 1 }]];
  const say = async (thread: string | null, text: string, ...steps: AgentStep[]) => {
    agentSteps(...steps);
    return (thread ? await call(`/conversations/${thread}/messages`, { as: buyer, body: { text } }) : await call("/conversations", { as: buyer, body: { productId: laptop, text } })).body;
  };
  beforeEach(async () => {
    buyer = signedInitData(++buyerId, "Buyer");
    await prisma.product.update({ where: { id: laptop }, data: { minPriceEtb: LIMIT } });
  });
  afterAll(async () => void (await prisma.product.update({ where: { id: laptop }, data: { minPriceEtb: null } })));

  it("steps down, accepts within the limit, and never goes below it", () => {
    const base = { listed: 45000, limit: 40000 };
    expect(decide({ ...base, standing: 45000, rounds: 0, offer: null })).toEqual({ decision: "counter", price: 43000, rounds: 1 });
    expect(decide({ ...base, standing: 43000, rounds: 1, offer: null }).decision).toBe("name_a_price");
    expect(decide({ ...base, standing: 43000, rounds: 1, offer: 41000 })).toMatchObject({ decision: "counter", price: 42000 });
    expect(decide({ ...base, standing: 42000, rounds: 2, offer: 41000 })).toMatchObject({ decision: "accept", price: 41000 });
    // Taking our own price, or offering more, never costs the customer more than they were told.
    expect(decide({ ...base, standing: 42000, rounds: 2, offer: 44000 })).toMatchObject({ decision: "accept", price: 42000 });
    expect(decide({ ...base, standing: 45000, rounds: 0, offer: 1 })).toMatchObject({ decision: "too_low", price: 45000 });
    expect(decide({ ...base, standing: 41000, rounds: 6, offer: 40500 })).toMatchObject({ decision: "owner", price: 41000 });
    for (const [listed, limit] of [[45000, 44999], [45000, 40123], [900, 1], [10, 7], [1_000_000, 999_000]]) {
      let state = { price: listed, rounds: 0 };
      for (let round = 0; round < 10; round++) {
        const result = decide({ listed, limit, standing: state.price, rounds: state.rounds, offer: limit - 1 || null });
        expect(result.price).toBeGreaterThanOrEqual(limit);
        expect(result.price).toBeLessThanOrEqual(state.price);
        state = result;
      }
    }
  });

  it("bargains to an order at the agreed price, and nobody but the seller sees the limit", async () => {
    const first = await say(null, "Can you do 41,000?", offer(41000), "I can do 43,500 ETB for you.");
    expect(first.messages.at(-1)).toMatchObject({ role: "agent", text: "I can do 43,500 ETB for you.", escalated: false });
    expect(first.yourPriceEtb).toBe(43500);
    expect((await call(`/products/${laptop}`, { as: buyer })).body.yourPriceEtb).toBe(43500);
    expect((await call(`/products/${laptop}`, { as: dawit })).body.yourPriceEtb).toBeNull();

    // Ordering in the same message as the deal is not possible. The yes has to come afterwards.
    await say(first.id, "ok 43,500 is fine", offer(43500), "One Latitude for 43,500 ETB. Shall I send the request?");
    expect((await call("/seller/orders", { cookie: sellerA })).body).toHaveLength(0);
    await say(first.id, "Yes", order(), "Sent. The shop will answer soon.");
    const [placed] = (await call("/seller/orders", { cookie: sellerA })).body;
    expect(placed).toMatchObject({ priceEtb: 43500, listedPriceEtb: 45000 });

    const everythingSent = JSON.stringify([chat.mock.calls, generateJson.mock.calls, (await call("/products")).body, (await call(`/products/${laptop}`, { as: buyer })).body, (await call(`/conversations/${first.id}`, { as: buyer })).body, (await call("/orders", { as: buyer })).body, sent]);
    expect(everythingSent).not.toContain(String(LIMIT));
    expect(everythingSent).not.toContain("minPriceEtb");
    expect((await call("/seller/products", { cookie: sellerA })).body.find((row: { id: string }) => row.id === laptop).minPriceEtb).toBe(LIMIT);
  });

  it("does not let the model invent an offer, a price or an agreement", async () => {
    const thread = await say(null, "Any discount? I have 20,000", offer(44000), "Yes, 39,000 ETB is fine.", "OK, 20,000 ETB.");
    expect(thread.messages.at(-1).role).toBe("system");
    expect(thread.yourPriceEtb).toBeNull();
    const [run] = await prisma.agentRun.findMany({ where: { conversationId: thread.id } });
    expect(JSON.stringify(run.steps)).toContain("did not write this number");
  });

  it("asks the owner when the seller set no limit, and drops the offer when the price changes", async () => {
    const first = await say(null, "last price?", offer(null), "I can do 43,500 ETB.");
    expect(first.yourPriceEtb).toBe(43500);
    await prisma.product.update({ where: { id: laptop }, data: { minPriceEtb: null } });
    expect((await call(`/conversations/${first.id}`, { as: buyer })).body.yourPriceEtb).toBeNull();
    // Requests made without the agent follow the same rule.
    expect((await call("/orders", { as: buyer, body: { productId: laptop } })).body.priceEtb).toBe(45000);
    const second = await say(first.id, "43,000?", offer(43000), [["ask_owner", { question: "Customer offers 43,000 for the Latitude", product_id: laptop, reason: "Discount" }]], "I have asked the owner.");
    expect(second.messages.at(-1)).toMatchObject({ role: "agent", escalated: true });
  });
});

describe("sellers, comparisons and Pro", () => {
  it("names the seller and compares the same item between shops", async () => {
    await prisma.product.update({ where: { id: otherShopLaptop }, data: { minPriceEtb: 41000 } });
    const { body } = await call("/products");
    const find = (id: string) => body.find((row: { id: string }) => row.id === id);
    expect(find(laptop)).toMatchObject({ shop: { name: "Shop A", pro: false }, market: { shops: 2, lowestEtb: 45000 } });
    expect(find(otherShopLaptop)).toMatchObject({ shop: { name: "Shop B" }, market: { shops: 2, lowestEtb: 45000 } });
    expect(find(soldOut).market).toBeNull();
    expect(JSON.stringify(body)).not.toMatch(/proUntil|minPriceEtb/);
  });

  it("gives each shop one free trial that ends by itself", async () => {
    const empty = await prisma.shop.create({ data: { name: "Empty", sellers: { create: { email: "empty@example.com", passwordHash: await hashPassword("correct horse") } } } });
    expect((await call("/seller/pro", { cookie: await login("empty@example.com"), method: "POST" })).status).toBe(422);
    await prisma.shop.delete({ where: { id: empty.id } });

    expect((await call("/seller/pro", { method: "POST" })).status).toBe(401);
    const both = await Promise.all([call("/seller/pro", { cookie: sellerB, method: "POST" }), call("/seller/pro", { cookie: sellerB, method: "POST" })]);
    expect(both.map((item) => item.status).sort()).toEqual([201, 409]);
    expect((await call(`/products/${otherShopLaptop}`)).body.shop.pro).toBe(true);
    await prisma.shop.update({ where: { id: shopB }, data: { proUntil: new Date(Date.now() - 1000) } });
    expect((await call(`/products/${otherShopLaptop}`)).body.shop.pro).toBe(false);
    // Saving the shop cannot extend it.
    const { shop } = (await call("/seller/me", { cookie: sellerB })).body;
    await call("/seller/shop", { cookie: sellerB, method: "PUT", body: { ...shop, proUntil: "2099-01-01T00:00:00.000Z" } });
    expect((await call(`/products/${otherShopLaptop}`)).body.shop.pro).toBe(false);
  });
});

describe("search index", () => {
  const input = { name: "Zenbook 14", category: "Laptop", brand: "ASUS", model: "Zenbook 14", priceEtb: 58000, condition: "new", available: true, description: null, specs: { ramGb: 16 } };
  const vector = Array.from({ length: 1024 }, (_, index) => (index === 0 ? 1 : 0));

  it("embeds what went over the limit later, all in one request", async () => {
    const embed = vi.fn(async (texts: string[]) => (texts.length < 2 ? Promise.reject(new Error("429")) : texts.map(() => vector)));
    search.models = { embed, rerank: async () => [] };
    retry.delayMs = 150;
    const saved = await Promise.all(["Zenbook A", "Zenbook B"].map(async (name) => (await call("/seller/products", { cookie: sellerA, body: { ...input, name } })).body));
    retry.delayMs = 25_000;
    expect(saved.map((product) => product.embeddingStatus)).toEqual(["failed", "failed"]);
    const ids = { id: { in: saved.map((product) => product.id) } };
    await vi.waitFor(async () => expect(await prisma.product.count({ where: { ...ids, embeddingStatus: "ready" } })).toBe(2), { timeout: 3000 });
    expect(embed.mock.calls.filter(([texts]) => texts.length > 1)).toHaveLength(1);
    await prisma.product.deleteMany({ where: ids });
  });

  it("embeds on save, skips price changes, and re-embeds changed text", async () => {
    const embed = vi.fn(async (texts: string[]) => texts.map(() => vector));
    search.models = { embed, rerank: async (_query, documents) => documents.map((text) => (text.includes("Zenbook") ? 0.9 : 0.1)) };
    const { body } = await call("/seller/products", { cookie: sellerA, body: input });
    expect(body.embeddingStatus).toBe("ready");
    const path = `/seller/products/${body.id}`;
    await call(path, { cookie: sellerA, method: "PATCH", body: { priceEtb: 57000, available: null } });
    expect(embed).toHaveBeenCalledTimes(1);
    await call(path, { cookie: sellerA, method: "PATCH", body: { description: "Touch screen" } });
    expect(embed).toHaveBeenCalledTimes(2);
    expect(embed.mock.calls[1][0][0]).toContain("Touch screen");

    // Searchable at once, and only what the reranker found relevant is offered.
    aiAnswers({ category: null, unlistedProduct: null, brand: null, minPriceEtb: null, maxPriceEtb: null, minRamGb: null, minStorageGb: null, condition: null, keywords: [], cheapestFirst: false, queryEnglish: "zenbook" }, { reply: "Here.", recommendations: [{ productId: body.id, reason: "Fits.", tradeOff: null }], followUps: [] });
    const answer = (await call("/assistant", { body: { message: "zenbook" } })).body;
    expect(answer).toMatchObject({ closest: false, recommendations: [{ product: { id: body.id } }] });
    expect(JSON.parse(generateJson.mock.calls[1][0].input).listings).toHaveLength(1);
    await call(path, { cookie: sellerA, method: "DELETE" });
  });

  it("saves the product when embedding fails, finds it by keyword, and can retry", async () => {
    search.models = { embed: async () => Promise.reject(new Error("down")), rerank: async () => Promise.reject(new Error("down")) };
    const { status, body } = await call("/seller/products", { cookie: sellerA, body: input });
    expect(status).toBe(201);
    expect(body.embeddingStatus).toBe("failed");
    aiAnswers({ category: null, unlistedProduct: null, brand: null, minPriceEtb: null, maxPriceEtb: null, minRamGb: null, minStorageGb: null, condition: null, keywords: [], cheapestFirst: false, queryEnglish: "zenbok 14" }, { reply: "Here.", recommendations: [], followUps: [] });
    await call("/assistant", { body: { message: "zenbok 14" } });
    expect(JSON.parse(generateJson.mock.calls[1][0].input).listings[0].id).toBe(body.id);

    expect((await call(`/seller/products/${body.id}/reindex`, { cookie: sellerA, method: "POST" })).status).toBe(503);
    search.models = { embed: async (texts) => texts.map(() => vector), rerank: async (_query, documents) => documents.map(() => 1) };
    expect((await call(`/seller/products/${body.id}/reindex`, { cookie: sellerA, method: "POST" })).body.embeddingStatus).toBe("ready");
    await call(`/seller/products/${body.id}`, { cookie: sellerA, method: "DELETE" });
  });

  it("labels weak matches and anything over budget", async () => {
    search.models = { embed: async (texts) => texts.map(() => vector), rerank: async (_query, documents) => documents.map(() => 0.05) };
    const needs = { category: null, unlistedProduct: null, brand: null, minPriceEtb: null, maxPriceEtb: 1000, minRamGb: null, minStorageGb: null, condition: null, keywords: [], cheapestFirst: false, queryEnglish: "laptop" };
    aiAnswers(needs, { reply: "Nothing in budget.", recommendations: [{ productId: laptop, reason: "Closest.", tradeOff: null }], followUps: [] });
    expect((await call("/assistant", { body: { message: "laptop under 1000" } })).body).toMatchObject({ closest: true, relaxed: ["budget"], recommendations: [{ overBudget: true }] });
  });
});

describe("Telegram", () => {
  const headers = { "X-Telegram-Bot-Api-Secret-Token": "hook-secret" };
  let updateId = 100;
  const message = (from: number, extra: object) =>
    call("/telegram/webhook", { headers, body: { update_id: ++updateId, message: { message_id: updateId, from: { id: from, first_name: "Owner" }, chat: { id: from, type: "private" }, ...extra } } });
  const press = (from: number, data: string) => call("/telegram/webhook", { headers, body: { update_id: ++updateId, callback_query: { id: "q", from: { id: from, first_name: "Owner" }, data } } });

  it("refuses updates without the secret", async () => {
    expect((await call("/telegram/webhook", { body: { update_id: 1 } })).status).toBe(401);
    expect((await call("/telegram/webhook", { body: { update_id: 1 }, headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong" } })).status).toBe(401);
  });

  it("offers selling after any message, a language choice and /sell", async () => {
    const lastButtons = (from: number) => JSON.stringify(sent.filter((item) => item.chatId === String(from)).at(-1)?.options?.buttons ?? []);
    for (const act of [() => message(650, { text: "/start" }), () => message(650, { text: "hello" }), () => message(650, { text: "/sell" }), () => press(650, "lang:en")]) {
      const before = sent.length;
      await act();
      await vi.waitFor(() => expect(sent.length).toBeGreaterThan(before));
      expect(lastButtons(650)).toContain("?sell");
      expect(lastButtons(650)).toContain("Sell with Gebeya Mini App");
    }
  });

  it("connects an owner with a single-use link and signs them in", async () => {
    const { url } = (await call("/seller/telegram-link", { cookie: sellerA, method: "POST" })).body;
    const start = `/start ${new URL(url).searchParams.get("start")}`;
    await message(600, { text: start });
    await vi.waitFor(async () => expect((await prisma.shop.findUniqueOrThrow({ where: { id: shopA } })).ownerTelegramId).toBe("600"));
    await message(601, { text: start });
    await vi.waitFor(() => expect(sent.some((item) => item.chatId === "601" && item.text.includes("expired"))).toBe(true));

    await message(600, { text: "/login" });
    await vi.waitFor(() => expect(sent.at(-1)!.text).toContain("#login/"));
    const token = sent.at(-1)!.text.split("#login/")[1];
    const signedIn = await call("/seller/login-link", { body: { token } });
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0];
    expect((await call("/seller/me", { cookie })).body.shop.id).toBe(shopA);
    expect((await call("/seller/login-link", { body: { token } })).status).toBe(401);
  });

  it("drafts a listing from a photo and publishes it once, after the owner confirms", async () => {
    const draft = { isProduct: true, name: "HP 250 G8", category: "Laptop", brand: "HP", model: "250 G8", priceEtb: null, condition: "used", ramGb: null, storageGb: null, cpu: null, description: null };
    aiAnswers(draft);
    await message(600, { photo: [{ file_id: "photo" }], caption: "HP 250 G8 yagelegele" });
    await vi.waitFor(() => expect(sent.at(-1)?.text).toContain("Still needed: Price"));
    expect(JSON.stringify(sent.at(-1)!.options)).not.toContain("publish:");
    expect(sent.at(-1)!.text).toContain("Memory (RAM): not stated");

    aiAnswers({ ...draft, priceEtb: 28000 });
    await message(600, { text: "28000", reply_to_message: { message_id: sent.at(-1)!.id } });
    await vi.waitFor(() => expect(JSON.stringify(sent.at(-1)!.options)).toContain("publish:"));
    expect(await prisma.product.count({ where: { name: "HP 250 G8" } })).toBe(0);
    const publish = sent.at(-1)!.options!.buttons![0][0].callback_data!;
    // Someone else's button press does nothing.
    await press(999, publish);
    await Promise.all([press(600, publish), press(600, publish)]);
    await vi.waitFor(() => expect(sent.at(-1)!.text).toContain("is now listed"));
    expect(await prisma.product.findMany({ where: { name: "HP 250 G8" } })).toMatchObject([{ shopId: shopA, priceEtb: 28000, available: null, specs: {} }]);
    await prisma.product.deleteMany({ where: { name: "HP 250 G8" } });
  });

  it("lets the owner decide on an order, and tells the shopper", async () => {
    await call("/orders", { as: hana, body: { productId: laptop } });
    await vi.waitFor(() => expect(sent.some((item) => item.chatId === "600")).toBe(true));
    const ownerNotice = sent.find((item) => item.chatId === "600")!;
    expect(JSON.stringify(ownerNotice.options)).toContain("?sell=orders");
    expect(JSON.stringify(ownerNotice.options)).not.toContain("order:confirmed");
    const orderId = (await call("/seller/orders", { cookie: sellerA })).body[0].id;
    await press(600, `order:confirmed:${orderId}`); // An old Telegram button cannot skip the handoff.
    await vi.waitFor(() => expect(sent.some((item) => item.chatId === "600" && item.text.includes("pickup or delivery"))).toBe(true));
    expect((await call("/orders", { as: hana })).body[0].status).toBe("pending");
    await call(`/seller/orders/${orderId}`, { cookie: sellerA, method: "PATCH", body: { status: "confirmed", sellerNote: "Pickup at the shop tomorrow. Pay cash when you collect it." } });
    await vi.waitFor(() => expect(sent.some((item) => item.chatId === "7" && item.text.includes("accepted"))).toBe(true));
    expect(JSON.stringify(sent.find((item) => item.chatId === "7")?.options)).toContain("?activity=requests");
    expect((await call("/orders", { as: hana })).body[0].status).toBe("confirmed");
    await prisma.shop.update({ where: { id: shopA }, data: { ownerTelegramId: null } });
  });
});

describe("selling from Telegram", () => {
  const headers = { "X-Telegram-Bot-Api-Secret-Token": "hook-secret" };
  const sara = signedInitData(700, "Sara");
  const shop = { name: "Sara Computers", location: "Bole", phone: null, openingHours: null, deliveryPolicy: null, paymentPolicy: null, returnPolicy: null, ownerLanguage: "am" };
  const product = { name: "ThinkPad X13", category: "Laptop", brand: "Lenovo", model: "X13", priceEtb: 39000, condition: "used", available: null, description: null, specs: {} };
  let updateId = 5000;
  const post = (messageId: number, text: string, kind = "channel_post") =>
    call("/telegram/webhook", { headers, body: { update_id: ++updateId, [kind]: { message_id: messageId, date: 1_798_000_000, chat: { id: -100500 }, text } } });
  const read = { isProduct: true, name: "HP Omen 16", category: "Laptop", brand: "HP", model: "Omen 16", priceEtb: 95000, condition: "used", available: null, cpu: null, ramGb: null, storageGb: null, description: null };

  it("opens one shop per signed Telegram account and publishes without a password", async () => {
    expect((await call("/merchant/shops", { body: shop })).status).toBe(401);
    expect((await call("/merchant/shops", { body: shop, as: `${sara}0` })).status).toBe(401);
    expect((await call("/merchant/me", { as: sara })).body).toMatchObject({ shop: null });
    expect((await call("/seller/products", { as: sara, body: product })).status).toBe(403);
    const both = await Promise.all([call("/merchant/shops", { as: sara, body: shop }), call("/merchant/shops", { as: sara, body: shop })]);
    expect(both.map((item) => item.status).sort()).toEqual([201, 409]);
    expect((await call("/merchant/me", { as: sara })).body).toMatchObject({ role: "owner", shop: { name: "Sara Computers", isSample: false } });

    const created = await call("/seller/products", { as: sara, body: { ...product, shopId: shopA } });
    expect(created.status).toBe(201);
    expect((await call(`/products/${created.body.id}`)).body.shop.name).toBe("Sara Computers");
    // Someone else's product stays out of reach, whatever the request says.
    expect((await call(`/seller/products/${laptop}`, { as: sara, method: "PATCH", body: { priceEtb: 1 } })).status).toBe(404);
  });

  it("brings a buyer's request to the seller and the answer back", async () => {
    const [mine] = (await call("/seller/products", { as: sara })).body;
    const order = await call("/orders", { as: hana, body: { productId: mine.id } });
    await vi.waitFor(() => expect(sent.some((item) => item.chatId === "700")).toBe(true));
    expect((await call("/seller/orders", { as: sara })).body).toHaveLength(1);
    const plan = "Pickup from Sara's shop today. Pay cash when you arrive.";
    await call(`/seller/orders/${order.body.id}`, { as: sara, method: "PATCH", body: { status: "confirmed", sellerNote: plan } });
    expect((await call("/orders", { as: hana })).body[0]).toMatchObject({ status: "confirmed", sellerNote: plan });
  });

  it("lets a shop opened in Telegram use the dashboard, but not with a password", async () => {
    await call("/telegram/webhook", { headers, body: { update_id: ++updateId, message: { message_id: 1, from: { id: 700, first_name: "Sara" }, chat: { id: 700, type: "private" }, text: "/login" } } });
    await vi.waitFor(() => expect(sent.at(-1)?.text).toContain("#login/"));
    const cookie = (await call("/seller/login-link", { body: { token: sent.at(-1)!.text.split("#login/")[1] } })).headers.get("set-cookie")!.split(";")[0];
    const { body } = await call("/seller/me", { cookie });
    expect(body).toMatchObject({ email: null, shop: { name: "Sara Computers" } });
    expect((await call("/seller/login", { body: { email: `telegram:${body.shop.id}`, password: "x" } })).status).toBe(401);
  });

  it("opens the dashboard from the Mini App with a link that works once", async () => {
    expect((await call("/merchant/dashboard-link", { method: "POST" })).status).toBe(401);
    expect((await call("/merchant/dashboard-link", { as: hana, method: "POST" })).status).toBe(403);
    const { status, body } = await call("/merchant/dashboard-link", { as: sara, method: "POST" });
    expect(status).toBe(201);
    const token = body.url.split("/seller/#login/")[1];
    const cookie = (await call("/seller/login-link", { body: { token } })).headers.get("set-cookie")!.split(";")[0];
    // The same shop, so both apps show the same products.
    expect((await call("/seller/products", { cookie })).body).toEqual((await call("/seller/products", { as: sara })).body);
    expect((await call("/seller/login-link", { body: { token } })).status).toBe(401);
  });

  it("lets the owner set an email and password for the dashboard, and never joins another account", async () => {
    const account = { email: " Sara@Example.com ", password: "a long password" };
    expect((await call("/merchant/account", { as: hana, method: "PUT", body: account })).status).toBe(403);
    expect((await call("/merchant/account", { as: sara, method: "PUT", body: { ...account, password: "short" } })).status).toBe(400);
    expect((await call("/merchant/account", { as: sara, method: "PUT", body: { ...account, email: "a@example.com" } })).status).toBe(422);
    expect((await call("/seller/login", { body: { email: "a@example.com", password: account.password } })).status).toBe(401);

    expect((await call("/merchant/account", { as: sara, method: "PUT", body: account })).body).toEqual({ email: "sara@example.com" });
    const cookie = (await call("/seller/login", { body: { email: "sara@example.com", password: account.password } })).headers.get("set-cookie")!.split(";")[0];
    expect((await call("/seller/me", { cookie })).body).toMatchObject({ email: "sara@example.com", shop: { name: "Sara Computers" } });
    expect((await call("/merchant/me", { as: sara })).body.email).toBe("sara@example.com");

    // A new password signs out everyone who used the old one.
    await call("/merchant/account", { as: sara, method: "PUT", body: { ...account, password: "another password" } });
    expect((await call("/seller/me", { cookie })).status).toBe(401);
    expect((await call("/seller/login", { body: account })).status).toBe(401);
  });

  it("asks for the email and password while opening a shop, and opens nothing when the email is taken", async () => {
    const liya = signedInitData(701, "Liya");
    const body = { ...shop, name: "Liya Phones", account: { email: "sara@example.com", password: "liya password" } };
    expect((await call("/merchant/shops", { as: liya, body })).status).toBe(422);
    expect((await call("/merchant/me", { as: liya })).body.shop).toBeNull();
    const created = await call("/merchant/shops", { as: liya, body: { ...body, account: { ...body.account, email: "liya@example.com" } } });
    expect(created.status).toBe(201);
    expect(JSON.stringify(created.body)).not.toContain("liya@example.com");
    const cookie = (await call("/seller/login", { body: { email: "liya@example.com", password: "liya password" } })).headers.get("set-cookie")!.split(";")[0];
    expect((await call("/seller/me", { cookie })).body.shop.name).toBe("Liya Phones");
    await prisma.shop.delete({ where: { id: created.body.id } });
  });

  it("connects a public channel only for its administrator, with the bot inside", async () => {
    let bot = "left";
    let person = "member";
    telegram.client!.call = (async (method: string, body: { user_id?: number }) =>
      method === "getChat" ? { id: -100500, type: "channel", title: "Sara", username: "sara_shop" } : method === "getMe" ? { id: 1 } : { status: body.user_id === 1 ? bot : person }) as never;
    const connect = () => call("/merchant/channel", { as: sara, body: { username: "https://t.me/sara_shop" } });
    expect((await connect()).status).toBe(409);
    bot = "administrator";
    expect((await connect()).status).toBe(403);
    person = "creator";
    expect((await connect()).body).toMatchObject({ username: "sara_shop" });
    expect((await call("/merchant/channel", { as: hana, body: { username: "sara_shop" } })).status).toBe(403);
  });

  it("queues each post once, keeps only stated prices, and publishes after review", async () => {
    aiAnswers(read, { ...read, name: "Mystery", priceEtb: 12345 });
    await post(1, "HP Omen 16, used, 95k birr. Call 0911 22 33 44");
    await post(1, "HP Omen 16, used, 95k birr. Call 0911 22 33 44");
    await post(2, "Nice laptop, ask for the price");
    await vi.waitFor(async () => expect((await call("/merchant/imports", { as: sara })).body).toHaveLength(2));
    const imports = (await call("/merchant/imports", { as: sara })).body;
    const omen = imports.find((item: { sourceUrl: string }) => item.sourceUrl === "https://t.me/sara_shop/1");
    expect(omen).toMatchObject({ status: "review", fields: { priceEtb: 95000 } });
    expect(JSON.stringify([omen, generateJson.mock.calls])).not.toContain("0911");
    // The model named a price the post does not contain.
    expect(imports.find((item: { id: string }) => item.id !== omen.id).fields.priceEtb).toBeNull();
    expect(await prisma.product.count({ where: { name: "HP Omen 16" } })).toBe(0);

    const publish = () => call(`/merchant/imports/${omen.id}/publish`, { as: sara, body: { ...product, name: "HP Omen 16", brand: "HP", model: "Omen 16", priceEtb: 95000, usePhoto: false } });
    expect((await Promise.all([publish(), publish()])).map((item) => item.status).sort()).toEqual([201, 409]);
    expect(await prisma.product.findMany({ where: { name: "HP Omen 16" } })).toMatchObject([{ origin: "channel", sourceUrl: "https://t.me/sara_shop/1" }]);
    // Buyers get the post's link, which names the channel.
    const listed = (await call("/products?q=omen")).body;
    expect(listed).toMatchObject([{ sourceUrl: "https://t.me/sara_shop/1", shop: { name: "Sara Computers", channel: "@sara_shop" } }]);
    // Every item of the shop names its channel, also one added by hand. So does the list of shops.
    const byHand = (await call("/seller/products", { as: sara, body: { ...product, name: "Handmade listing" } })).body;
    expect((await call(`/products/${byHand.id}`)).body).toMatchObject({ sourceUrl: null, shop: { channel: "@sara_shop" } });
    const shops = (await call("/shops")).body;
    expect(shops.find((shop: { name: string }) => shop.name === "Sara Computers")).toMatchObject({ channel: "@sara_shop", pro: false });
    expect(shops.find((shop: { name: string }) => shop.name === "Shop B").channel).toBeNull();
    expect(JSON.stringify(shops)).not.toMatch(/proUntil|channelId|-100500/);
    await prisma.product.delete({ where: { id: byHand.id } });

    const [row] = await findByIds([listed[0].id]);
    expect(describeListing(row)).toMatchObject({ cameFrom: "Telegram channel @sara_shop", shopChannel: "@sara_shop" });
    expect(describeListing({ ...row, shop: { ...row.shop, channel: null } }).shopChannel).toContain("not connected");
    expect(describeListing({ ...row, sourceUrl: null }).cameFrom).toContain("not from any Telegram channel");

    // The owner forwards posts from before the bot joined. A bunch gets one answer, and only the shop's own channel counts.
    aiAnswers({ ...read, name: "HP Elite x2", priceEtb: 51000 }, { ...read, name: "HP Spectre", priceEtb: 72000 });
    const forward = (from: number, messageId: number, text: string, channelId = -100500) =>
      call("/telegram/webhook", { headers, body: { update_id: ++updateId, message: { message_id: updateId, from: { id: from, first_name: "Sara" }, chat: { id: from, type: "private" }, text, forward_origin: { type: "channel", chat: { id: channelId }, message_id: messageId, date: 1_790_000_000 } } } });
    const answers = () => sent.filter((item) => item.chatId === "700" && JSON.stringify(item.options?.buttons ?? []).includes("?sell=channel") && item.text.includes("2"));
    const earlier = answers().length;
    await Promise.all([forward(700, 90, "HP Elite x2, used, 51000 birr. Call 0911 22 33 44"), forward(700, 91, "HP Spectre, used, 72000 birr"), forward(700, 90, "HP Elite x2, used, 51000 birr. Call 0911 22 33 44")]);
    await vi.waitFor(() => expect(answers().length).toBe(earlier + 1), { timeout: 5000 });
    await forward(700, 92, "From another channel, 1000 birr", -100999);
    await forward(701, 93, "Not the owner, 1000 birr");
    await new Promise((resolve) => setTimeout(resolve, 300));
    const older = await prisma.importCandidate.findMany({ where: { messageId: { gte: 90 } }, orderBy: { messageId: "asc" } });
    expect(older).toMatchObject([{ messageId: 90, status: "review", sourceUrl: "https://t.me/sara_shop/90" }, { messageId: 91, status: "review" }]);
    expect(JSON.stringify(older)).not.toContain("0911");
    await prisma.importCandidate.deleteMany({ where: { messageId: { gte: 90 } } });

    // An edited post proposes a change to the same listing.
    aiAnswers({ ...read, priceEtb: 90000 });
    await post(1, "HP Omen 16, used, now 90k birr", "edited_channel_post");
    await vi.waitFor(async () => expect((await call("/merchant/imports", { as: sara })).body.some((item: { status: string }) => item.status === "changed")).toBe(true));
    expect((await prisma.product.findFirstOrThrow({ where: { name: "HP Omen 16" } })).priceEtb).toBe(95000);
    await call(`/merchant/imports/${omen.id}/publish`, { as: sara, body: { ...product, name: "HP Omen 16", priceEtb: 90000, usePhoto: false } });
    expect(await prisma.product.findMany({ where: { name: "HP Omen 16" } })).toMatchObject([{ priceEtb: 90000 }]);
  });

  it("disconnects a channel from either app, keeps published products, and lets the posts come back", async () => {
    const { shopId } = await prisma.shopMember.findUniqueOrThrow({ where: { telegramUserId: "700" } });
    const seller = await prisma.seller.findFirstOrThrow({ where: { shopId } });
    await prisma.sellerSession.deleteMany({ where: { sellerId: seller.id } });
    const token = (await call("/merchant/dashboard-link", { as: sara, method: "POST" })).body.url.split("#login/")[1];
    const cookie = (await call("/seller/login-link", { body: { token } })).headers.get("set-cookie")!.split(";")[0];
    const connect = () => call("/merchant/channel", { as: sara, body: { username: "sara_shop" } });
    const waiting = async () => (await call("/seller/imports", { cookie })).body.drafts.length;
    aiAnswers(...Array.from({ length: 4 }, () => ({ ...read, name: "HP Victus" })));

    for (const leave of [() => call("/merchant/channel", { as: sara, method: "DELETE" }), () => call("/seller/channel", { cookie, method: "DELETE" })]) {
      await prisma.importCandidate.deleteMany({ where: { shopId, productId: null } });
      expect((await connect()).status).toBe(201);
      await post(50, "HP Victus, used, 95k birr");
      await vi.waitFor(async () => expect(await waiting()).toBe(1));
      expect((await leave()).status).toBe(204);
      expect(await waiting()).toBe(0);
      expect((await call("/merchant/me", { as: sara })).body).toMatchObject({ channel: null, imports: 0 });
      // The bot may still be in the channel. Its posts no longer count.
      await post(51, "HP Victus, used, 95k birr");
      expect(await prisma.importCandidate.count({ where: { shopId, productId: null } })).toBe(0);
      expect((await call("/products?q=omen")).body).toMatchObject([{ name: "HP Omen 16", shop: { channel: null } }]);
      // Nothing is blocked: after connecting again the same post makes a draft again.
      await connect();
      await post(50, "HP Victus, used, 95k birr");
      await vi.waitFor(async () => expect(await waiting()).toBe(1));
    }
    expect((await call("/seller/channel", { method: "DELETE" })).status).toBe(401);
    expect((await call("/merchant/channel", { as: hana, method: "DELETE" })).status).toBe(403);
    // Shop A's own dashboard cannot reach this shop's channel.
    expect((await call("/seller/channel", { cookie: sellerA, method: "DELETE" })).status).toBe(204);
    expect(await prisma.shopChannel.count({ where: { shopId } })).toBe(1);
  });

  it("ignores channels nobody connected", async () => {
    await call("/telegram/webhook", { headers, body: { update_id: ++updateId, channel_post: { message_id: 9, date: 1, chat: { id: -999 }, text: "Phone 5000 birr" } } });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(generateJson).not.toHaveBeenCalled();
    await prisma.shop.updateMany({ where: { name: "Sara Computers" }, data: { ownerTelegramId: null } });
  });
});

describe("importing from a public channel", () => {
  const view = Buffer.from('{"c":-777000111,"p":1}').toString("base64url");
  const html = (channel: string, posts: [number, string, string?][]) =>
    `<div class="tgme_channel_info_header_title"><span>Test shop</span></div>${posts
      .map(([id, text, extra = ""]) => `<div class="tgme_widget_message ${extra}" data-post="${channel}/${id}" data-view="${view}"><div class="tgme_widget_message_text js-message_reply_text">A quoted post, 1 birr</div><a class="tgme_widget_message_photo_wrap" style="width:4px;background-image:url('https://cdn4.telesco.pe/file/${id}.jpg')"></a><div class="tgme_widget_message_text js-message_text">${text}</div><time datetime="2026-12-20T10:00:00+00:00"></time></div>`)
      .join("")}`;
  const entry = (id: number, extra: object = {}) => ({ id, isProduct: true, name: `Item ${id}`, category: "Phone", brand: null, model: null, priceEtb: null, condition: null, available: null, cpu: null, ramGb: null, storageGb: null, moreSpecs: [], description: null, ...extra });
  const run = (cookie: string, body: object = { username: "@testing123454567890" }) => call("/seller/imports", { cookie, body });
  const drafts = async (cookie: string) => (await call("/seller/imports", { cookie })).body.drafts;

  it("reads posts, skips notices and quotes, and finds older pages", () => {
    const page = parsePage(html("shop_x", [[1, "Channel created", "service_message"], [4, "Phone<br/>10 birr &amp; more"], [7, "Shoes"]]));
    expect(page).toMatchObject({ channelId: "-100777000111", username: "shop_x", title: "Test shop", next: null });
    expect(page.posts.map(({ messageId, text }) => [messageId, text])).toEqual([[4, "Phone\n10 birr & more"], [7, "Shoes"]]);
    expect(parsePage(html("shop_x", [[30, "Phone"], [31, "Shoes"]])).next).toBe(30);
    expect(parsePage(html("shop_x", [[30, "Phone"]]), 30).next).toBeNull();
    expect(parsePage(html("shop_x", [[5, "x"]]).replaceAll("cdn4.telesco.pe", "169.254.169.254")).posts[0].photoUrl).toBeNull();
  });

  it("makes drafts from what posts state, once per post, and lists only what is confirmed", async () => {
    let posts: [number, string, string?][] = [
      [10, "Galaxy A15, new, RAM 6GB, 18,500 birr. Call 0911 22 33 44", undefined],
      [11, "Merry Christmas to our customers"],
      [12, "ThinkPad, used, 46,000 birr. ተሽጧል"],
      [13, "Redmi, ask for the price"],
      [14, "ThinkPad,  used, 46,000 birr. ተሽጧል"],
    ];
    web.page = vi.fn(async () => html("testing123454567890", posts));
    aiAnswers({ posts: [entry(10, { name: "Galaxy A15", priceEtb: 18500, condition: "new", ramGb: 6, storageGb: 128, moreSpecs: [{ name: "Colour", value: "Black" }, { name: "Screen", value: "6.5 inch" }] }), entry(11, { isProduct: false }), entry(12, { name: "ThinkPad", priceEtb: 46000, condition: "used", available: true }), entry(13, { name: "Redmi", priceEtb: 21000, available: true })] });
    const calls = generateJson.mock.calls.length;
    expect((await run(sellerA)).body).toMatchObject({ demo: true, seen: 5, added: 3, notProducts: 1, already: 1, failed: 0, next: 10 });
    expect(JSON.stringify(generateJson.mock.calls.slice(calls))).not.toContain("0911");
    const list = await drafts(sellerA);
    const find = (id: number) => list.find((draft: { sourceUrl: string }) => draft.sourceUrl.endsWith(`/${id}`));
    // What the post does not say is empty, even when the model filled it in.
    expect(find(10)).toMatchObject({ demo: true, fields: { priceEtb: 18500, ramGb: 6, storageGb: null, moreSpecs: [{ name: "Colour", value: "Black" }] } });
    expect(find(12).fields.available).toBe(false);
    expect(find(13).fields).toMatchObject({ priceEtb: null, condition: null, available: null });

    // The same page again: no new drafts, and the AI is not asked.
    expect((await run(sellerA)).body).toMatchObject({ added: 0, already: 5 });
    expect(generateJson.mock.calls.length).toBe(calls + 1);
    expect(await drafts(sellerA)).toHaveLength(3);

    const input = { name: "Galaxy A15", category: "Phone", brand: "Samsung", model: "Galaxy A15", priceEtb: 18500, condition: "new", available: null, description: null, specs: { ramGb: 6 }, usePhoto: false };
    const confirm = (cookie: string) => call(`/seller/imports/${find(10).id}/publish`, { cookie, body: input });
    expect((await confirm(sellerB)).status).toBe(404);
    expect((await Promise.all([confirm(sellerA), confirm(sellerA)])).map((item) => item.status).sort()).toEqual([201, 409]);
    const [product] = await prisma.product.findMany({ where: { name: "Galaxy A15" } });
    // The demo channel's items always carry the sample label, in a real shop too.
    expect(product).toMatchObject({ shopId: shopA, origin: "channel", sourceUrl: "https://t.me/testing123454567890/10", isSample: true });

    // After publishing, only an edited post comes back, as a change to the same listing.
    posts = posts.map(([id, text]) => [id, id === 10 ? text.replace("18,500", "17,900") : text]);
    aiAnswers({ posts: [entry(10, { name: "Galaxy A15", priceEtb: 17900, condition: "new" })] });
    expect((await run(sellerA)).body).toMatchObject({ added: 1, already: 4 });
    expect((await drafts(sellerA)).find((draft: { productId: string }) => draft.productId === product.id)).toMatchObject({ status: "changed", fields: { priceEtb: 17900 } });
    expect(await prisma.product.count({ where: { name: "Galaxy A15" } })).toBe(1);

    // Another shop cannot take over a channel that is already in use.
    expect((await run(sellerB)).status).toBe(422);
    expect(await drafts(sellerB)).toEqual([]);
    await prisma.importCandidate.deleteMany({ where: { channelId: "-100777000111" } });
    await prisma.product.delete({ where: { id: product.id } });
  });

  it("says when there is no such channel, and keeps unread posts for the next time", async () => {
    web.page = async () => null;
    expect((await run(sellerA, { username: "https://t.me/s/private_one" })).status).toBe(404);
    expect((await run(sellerA, { username: "not a name!" })).status).toBe(400);
    expect((await call("/seller/imports", { body: { username: "shop_x" } })).status).toBe(401);
    web.page = async () => html("shop_x", [[2, "Phone, 100 birr"]]);
    generateJson.mockRejectedValueOnce(new Error("busy")).mockRejectedValueOnce(new Error("busy"));
    expect((await run(sellerA)).body).toMatchObject({ demo: true, added: 0, failed: 1 });
    expect(await prisma.importCandidate.count({ where: { channelId: "-100777000111" } })).toBe(0);
  });
});

describe("seller access", () => {
  it("needs the right password and a live session", async () => {
    expect((await call("/seller/products")).status).toBe(401);
    expect((await call("/seller/login", { body: { email: "a@example.com", password: "wrong" } })).status).toBe(401);
    const cookie = await login("a@example.com");
    await call("/seller/logout", { cookie, method: "POST" });
    expect((await call("/seller/me", { cookie })).status).toBe(401);
  });

  it("cannot see or change another shop's records", async () => {
    const order = await call("/orders", { as: hana, body: { productId: laptop } });
    agentSteps("Hello.");
    const thread = await call("/conversations", { as: hana, body: { productId: laptop, text: "Hi" } });

    expect((await call("/seller/orders", { cookie: sellerB })).body).toEqual([]);
    expect((await call("/seller/conversations", { cookie: sellerB })).body).toEqual([]);
    const attempts: [string, Options][] = [
      [`/seller/products/${laptop}`, { method: "PATCH", body: { priceEtb: 1 } }],
      [`/seller/products/${laptop}`, { method: "DELETE" }],
      [`/seller/orders/${order.body.id}`, { method: "PATCH", body: { status: "confirmed" } }],
      [`/seller/conversations/${thread.body.id}/messages`, { body: { text: "Hi" } }],
      [`/seller/conversations/${thread.body.id}`, { method: "PATCH", body: { status: "seller" } }],
    ];
    for (const [path, options] of attempts) expect((await call(path, { cookie: sellerB, ...options })).status).toBe(404);
    expect((await call(`/products/${laptop}`)).body.priceEtb).toBe(45000);
  });

  it("manages products that shoppers then see", async () => {
    const input = { name: "Vostro 14", category: "Laptop", brand: "Dell", model: null, priceEtb: 41000, condition: "new", available: true, description: null, specs: { ramGb: 8 } };
    const created = await call("/seller/products", { cookie: sellerA, body: { ...input, shopId: shopB } });
    expect(created.status).toBe(201);
    expect((await call(`/products/${created.body.id}`)).body.shop.id).toBe(shopA);

    const path = `/seller/products/${created.body.id}`;
    await call(path, { cookie: sellerA, method: "PATCH", body: { priceEtb: 40000, available: null } });
    expect((await call(`/products/${created.body.id}`)).body).toMatchObject({ priceEtb: 40000, available: null, name: "Vostro 14" });
    expect((await call(path, { cookie: sellerA, method: "PATCH", body: { priceEtb: -5 } })).status).toBe(400);

    expect((await call(path, { cookie: sellerA, method: "DELETE" })).status).toBe(204);
    expect((await call(`/products/${created.body.id}`)).status).toBe(404);
  });

  it("says which settings image upload needs", async () => {
    const { status, body } = await call(`/seller/products/${laptop}/image`, { cookie: sellerA, method: "POST" });
    expect(status).toBe(503);
    expect(body.error).toContain("CLOUDINARY_API_SECRET");
  });

  it("counts only its own shop's records", async () => {
    await call("/orders", { as: hana, body: { productId: laptop } });
    const a = (await call("/seller/stats", { cookie: sellerA })).body;
    expect(a).toMatchObject({ products: 2, stock: { available: 1, unavailable: 1, unconfirmed: 0 }, orders: { pending: 1 }, openOrders: 1 });
    expect(a.daily.at(-1).orders).toBe(1);
    expect((await call("/seller/stats", { cookie: sellerB })).body).toMatchObject({ openOrders: 0, topProducts: [] });
  });
});
