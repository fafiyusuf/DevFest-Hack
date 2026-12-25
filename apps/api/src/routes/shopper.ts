import { Router } from "express";
import { z } from "zod";
import { AiError, type AiProvider } from "../ai/provider.js";
import { findByIds } from "../ai/catalogue.js";
import { assist, compare, explain } from "../ai/shopper.js";
import { receiveShopperMessage, shopperThread } from "../conversations.js";
import { channelName, prisma, publicProduct } from "../db.js";
import { HttpError, param, parse } from "../http.js";
import { LANGUAGES } from "../i18n.js";
import { offeredPrice } from "../bargain.js";
import { readShopper, requireShopper } from "../identity.js";
import { comparableListings, listed, priceRanges } from "../insights.js";
import { isPro } from "../pro.js";
import { aiLimit, writeLimit } from "../limits.js";
import { createOrderRequest, OPEN_STATUSES, OrderError, shopperOrder } from "../orders.js";

const id = z.string().min(1).max(64);
const text = z.string().trim().min(1).max(1000);

const productQuery = z.object({
  q: z.string().max(200).optional(),
  category: z.string().max(80).optional(),
  shopId: id.optional(),
  inStock: z.enum(["true", "false"]).optional(),
  maxPrice: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    // The column is a 32-bit integer; anything above it means "no limit".
    .transform((value) => Math.min(value, 2_147_483_647))
    .optional(),
});

const language = z.enum(LANGUAGES).optional();

const aiUnavailable = (error: unknown): never => {
  if (error instanceof AiError) throw new HttpError(503, "The AI service is unavailable right now. Please try again shortly.");
  throw error;
};

async function listedProduct(productId: string) {
  const product = await prisma.product.findFirst({ where: { id: productId, archivedAt: null }, select: publicProduct });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

export function shopperRoutes(provider: AiProvider | null) {
  const router = Router();

  // Catalogue

  router.get("/products", async (request, response) => {
    const { q, category, shopId, inStock, maxPrice } = parse(productQuery, request.query);
    const words = (q ?? "").split(/\s+/).filter(Boolean).slice(0, 8);
    const products = await prisma.product.findMany({
      where: {
        archivedAt: null,
        AND: words.map((word) => {
          const contains = { contains: word, mode: "insensitive" as const };
          return { OR: [{ name: contains }, { category: contains }, { brand: contains }, { model: contains }, { shop: { name: contains } }] };
        }),
        ...(category ? { category: { equals: category, mode: "insensitive" } } : {}),
        ...(shopId ? { shopId } : {}),
        ...(inStock === "true" ? { available: true } : {}),
        ...(maxPrice !== undefined ? { priceEtb: { lte: maxPrice } } : {}),
      },
      select: publicProduct,
      orderBy: [{ priceEtb: "asc" }, { id: "asc" }],
      take: 200,
    });
    response.json(await listed(products));
  });

  router.get("/products/:id", async (request, response) => {
    const row = await listedProduct(param(request, "id"));
    const shopper = readShopper(request);
    const [product] = await listed([row]);
    response.json({ ...product, yourPriceEtb: shopper && (await offeredPrice({ telegramUserId: shopper.id }, row)) });
  });

  router.get("/products/:id/insights", async (request, response) => {
    response.json(await comparableListings(await listedProduct(param(request, "id"))));
  });

  router.get("/price-ranges", async (_request, response) => {
    response.json(await priceRanges());
  });

  router.get("/shops", async (_request, response) => {
    const shops = await prisma.shop.findMany({
      where: { products: { some: { archivedAt: null } } },
      select: {
        id: true,
        name: true,
        location: true,
        description: true,
        isSample: true,
        proUntil: true,
        channel: { select: { username: true } },
        _count: { select: { products: { where: { archivedAt: null } } } },
      },
      orderBy: { name: "asc" },
    });
    response.json(shops.map(({ _count, proUntil, channel, ...shop }) => ({ ...shop, pro: isPro(proUntil), channel: channelName(channel), productCount: _count.products })));
  });

  // AI

  router.post("/assistant", aiLimit, async (request, response) => {
    const input = parse(
      z.object({
        message: text,
        history: z.array(z.object({ role: z.enum(["shopper", "assistant"]), text: z.string().max(2000) })).max(12).default([]),
        shownProductIds: z.array(id).max(8).default([]),
        language,
      }),
      request.body,
    );
    const answer = await assist(provider, input);
    const products = await listed(answer.recommendations.map((item) => item.product));
    response.json({ ...answer, recommendations: answer.recommendations.map((item, index) => ({ ...item, product: products[index] })) });
  });

  router.post("/products/:id/explain", aiLimit, async (request, response) => {
    const product = await listedProduct(param(request, "id"));
    const input = parse(z.object({ language }), request.body ?? {});
    response.json(await explain(provider, product, input.language).catch(aiUnavailable));
  });

  router.post("/compare", aiLimit, async (request, response) => {
    const { productIds, need, ...rest } = parse(
      z.object({ productIds: z.array(id).min(2).max(3), need: z.string().trim().max(500).nullish(), language }),
      request.body,
    );
    const ids = [...new Set(productIds)];
    const products = await findByIds(ids);
    if (ids.length < 2 || products.length !== ids.length) throw new HttpError(404, "Choose two or three listed products");
    response.json(await compare(provider, products, need || null, rest.language).catch(aiUnavailable));
  });

  // The language someone picked. The shop's agent and the bot follow it too.
  router.get("/me", requireShopper, async (request, response) => {
    const user = await prisma.telegramUser.findUnique({ where: { id: request.shopper!.id } });
    response.json({ language: user?.language ?? null });
  });

  router.put("/me", requireShopper, writeLimit, async (request, response) => {
    const chosen = parse(z.object({ language: z.enum(LANGUAGES) }), request.body);
    const { id: shopperId } = request.shopper!;
    await prisma.telegramUser.upsert({ where: { id: shopperId }, create: { id: shopperId, ...chosen }, update: chosen });
    response.json(chosen);
  });

  // Order requests

  router.get("/orders", requireShopper, async (request, response) => {
    response.json(
      await prisma.orderRequest.findMany({
        where: { telegramUserId: request.shopper!.id },
        select: shopperOrder,
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    );
  });

  router.post("/orders", requireShopper, writeLimit, async (request, response) => {
    const input = parse(
      z.object({ productId: id, quantity: z.number().int().min(1).max(100).default(1), message: z.string().trim().max(500).nullish() }),
      request.body,
    );
    const product = await listedProduct(input.productId);
    try {
      const agreedPriceEtb = await offeredPrice({ telegramUserId: request.shopper!.id }, product);
      const order = await createOrderRequest({ product, shopper: request.shopper!, quantity: input.quantity, message: input.message || null, agreedPriceEtb });
      response.status(201).json(order);
    } catch (error) {
      if (error instanceof OrderError) throw new HttpError(409, error.message);
      throw error;
    }
  });

  router.post("/orders/:id/cancel", requireShopper, async (request, response) => {
    const where = { id: param(request, "id"), telegramUserId: request.shopper!.id };
    const { count } = await prisma.orderRequest.updateMany({
      where: { ...where, status: { in: OPEN_STATUSES } },
      data: { status: "cancelled" },
    });
    const order = await prisma.orderRequest.findFirst({ where, select: shopperOrder });
    if (!order) throw new HttpError(404, "Request not found");
    if (!count) throw new HttpError(409, "The seller has already decided on this request");
    response.json(order);
  });

  // Enquiries

  const ownThread = async (conversationId: string, telegramUserId: string) => {
    const thread = await prisma.conversation.findFirst({ where: { id: conversationId, telegramUserId }, select: shopperThread });
    if (!thread) throw new HttpError(404, "Conversation not found");
    return { ...thread, yourPriceEtb: await offeredPrice({ id: conversationId }, thread.product) };
  };

  router.get("/conversations", requireShopper, async (request, response) => {
    const threads = await prisma.conversation.findMany({
      where: { telegramUserId: request.shopper!.id },
      select: { ...shopperThread, messages: { ...shopperThread.messages, orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    });
    response.json(threads);
  });

  router.get("/conversations/:id", requireShopper, async (request, response) => {
    response.json(await ownThread(param(request, "id"), request.shopper!.id));
  });

  // One thread per shopper and product, so asking again continues the same conversation.
  router.post("/conversations", requireShopper, aiLimit, async (request, response) => {
    const input = parse(z.object({ productId: id, text }), request.body);
    const shopper = request.shopper!;
    const product = await listedProduct(input.productId);
    const { id: conversationId } = await prisma.conversation.upsert({
      where: { productId_telegramUserId: { productId: product.id, telegramUserId: shopper.id } },
      create: { productId: product.id, shopId: product.shop.id, telegramUserId: shopper.id, shopperName: shopper.name },
      update: { shopperName: shopper.name },
      select: { id: true },
    });
    await receiveShopperMessage(provider, conversationId, input.text);
    response.status(201).json(await ownThread(conversationId, shopper.id));
  });

  router.post("/conversations/:id/messages", requireShopper, aiLimit, async (request, response) => {
    const input = parse(z.object({ text }), request.body);
    const thread = await ownThread(param(request, "id"), request.shopper!.id);
    await receiveShopperMessage(provider, thread.id, input.text);
    response.status(201).json(await ownThread(thread.id, request.shopper!.id));
  });

  return router;
}
