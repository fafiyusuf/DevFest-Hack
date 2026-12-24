import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiProvider } from "../src/ai/provider.js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { hashPassword } from "../src/identity.js";

if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to a throwaway database to run the API tests");

const generateJson = vi.fn<AiProvider["generateJson"]>();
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
  server = createApp({ generateJson }).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

  await prisma.$executeRaw`TRUNCATE "Shop", "Seller", "SellerSession", "Product", "OrderRequest", "Conversation", "Message" CASCADE`;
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
    expect((await call(`/products/${laptop}/insights`)).body).toMatchObject({ count: 3, shopCount: 2, stats: { lowest: 45000, highest: 52000, median: 47000 } });
    expect((await call(`/products/${soldOut}/insights`)).body.stats).toBeNull();
    expect((await call("/price-ranges")).body).toMatchObject([{ productId: laptop, count: 3, lowest: 45000, highest: 52000 }]);
  });
});

describe("shopping assistant", () => {
  const needs = { category: "Laptop", unlistedProduct: null, brand: null, minPriceEtb: null, maxPriceEtb: 50000, minRamGb: null, minStorageGb: null, condition: null, keywords: [] };

  it("gives the model only available, in-budget listings and returns its picks", async () => {
    aiAnswers(needs, { reply: "This one is 45,000 ETB.", recommendations: [{ productId: laptop, reason: "Fits your budget.", tradeOff: null }], followUps: [] });
    const { body } = await call("/assistant", { body: { message: "laptop under 50000" } });
    expect(body).toMatchObject({ mode: "ai", recommendations: [{ product: { id: laptop } }] });
    const listings = JSON.parse(generateJson.mock.calls[1][0].input).listings.map((listing: { id: string }) => listing.id);
    expect(listings.sort()).toEqual([laptop, otherShopLaptop].sort());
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
    const decided = await call(path, { cookie: sellerA, method: "PATCH", body: { status: "confirmed", sellerNote: "Friday works" } });
    expect(decided.status).toBe(200);
    expect((await call("/orders", { as: hana })).body).toMatchObject([{ status: "confirmed", sellerNote: "Friday works" }]);

    expect((await call(path, { cookie: sellerA, method: "PATCH", body: { status: "rejected" } })).status).toBe(409);
    expect((await call(`/orders/${created.body.id}/cancel`, { as: hana, method: "POST" })).status).toBe(409);
  });

  it("requires a verified shopper", async () => {
    expect((await call("/orders", { body: { productId: laptop } })).status).toBe(401);
    expect((await request(signedInitData(7, "Hana", "2:forged"))).status).toBe(401);
    expect((await call("/orders", { headers: { "X-Demo-Shopper": "browser-123" } })).status).toBe(401);
  });

  it("refuses unavailable products, bad quantities and duplicates", async () => {
    expect((await request(hana, soldOut)).status).toBe(409);
    expect((await call("/orders", { as: hana, body: { productId: laptop, quantity: 0 } })).status).toBe(400);
    await request(hana);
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

describe("enquiries and the seller agent", () => {
  const ask = (text: string, as = hana) => call("/conversations", { as, body: { productId: laptop, text } });

  it("answers from the shop's own data", async () => {
    aiAnswers({ answer: "Delivery costs 200 ETB.", needsSeller: false, reason: null });
    const { body } = await ask("How much is delivery?");
    expect(body).toMatchObject({ status: "ai", messages: [{ role: "shopper" }, { role: "agent", text: "Delivery costs 200 ETB.", escalated: false }] });
    expect(generateJson.mock.calls[0][0].input).not.toContain(otherShopLaptop);
  });

  it("escalates, lets the seller take over, and hands back", async () => {
    aiAnswers({ answer: "The seller needs to confirm a discount.", needsSeller: true, reason: "Discount request" });
    const { body } = await ask("Any discount?");
    expect(body.status).toBe("needs_seller");
    expect(body.escalationReason).toBeUndefined();
    const path = `/seller/conversations/${body.id}`;
    expect((await call("/seller/conversations", { cookie: sellerA })).body).toMatchObject([{ status: "needs_seller", escalationReason: "Discount request" }]);

    await call(`${path}/messages`, { cookie: sellerA, body: { text: "No discount today." } });
    generateJson.mockClear();
    const next = await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "OK, thanks" } });
    expect(next.body.status).toBe("seller");
    expect(generateJson).not.toHaveBeenCalled();
    expect(next.body.messages.map((message: { role: string }) => message.role)).toEqual(["shopper", "agent", "seller", "shopper"]);

    await call(path, { cookie: sellerA, method: "PATCH", body: { status: "ai" } });
    aiAnswers({ answer: "Happy to help.", needsSeller: false, reason: null });
    expect((await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "Hello again" } })).body.status).toBe("ai");
  });

  it("passes the question to the seller when the model fails or invents a price", async () => {
    aiAnswers({ answer: "Yes, 30,000 ETB is fine.", needsSeller: false, reason: null }, { answer: "Sure, 30k works.", needsSeller: false, reason: null });
    const { body } = await ask("Will you take 30000?");
    expect(body.status).toBe("needs_seller");
    expect(body.messages.at(-1).role).toBe("system");
    expect(JSON.stringify(body.messages)).not.toContain("30k works");
  });

  it("drops a late AI answer after the seller takes over", async () => {
    aiAnswers({ answer: "First.", needsSeller: false, reason: null });
    const { body } = await ask("Hi");
    generateJson.mockImplementationOnce(async () => {
      await call(`/seller/conversations/${body.id}/messages`, { cookie: sellerA, body: { text: "I am here." } });
      return JSON.stringify({ answer: "Too late.", needsSeller: false, reason: null });
    });
    const next = await call(`/conversations/${body.id}/messages`, { as: hana, body: { text: "Anyone?" } });
    expect(next.body.messages.at(-1).text).toBe("I am here.");
  });

  it("does not call the model when the shop switched its agent off", async () => {
    await prisma.shop.update({ where: { id: shopA }, data: { agentEnabled: false } });
    expect((await ask("Hello?")).body.status).toBe("needs_seller");
    expect(generateJson).not.toHaveBeenCalled();
    await prisma.shop.update({ where: { id: shopA }, data: { agentEnabled: true } });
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
    aiAnswers({ answer: "Hello.", needsSeller: false, reason: null });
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
