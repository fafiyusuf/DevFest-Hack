import { Router } from "express";
import { z } from "zod";
import { AiError, type AiProvider } from "../ai/provider.js";
import { findByIds } from "../ai/catalogue.js";
import { assist, compare, explain } from "../ai/shopper.js";
import { receiveShopperMessage, shopperThread } from "../conversations.js";
import { prisma, publicProduct } from "../db.js";
import { HttpError, param, parse } from "../http.js";
import { requireShopper } from "../identity.js";
import { comparableListings, priceRanges } from "../insights.js";
import { aiLimit, writeLimit } from "../limits.js";
import { OPEN_STATUSES } from "../orders.js";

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

const orderSelect = {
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
    response.json(products);
  });

  router.get("/products/:id", async (request, response) => {
    response.json(await listedProduct(param(request, "id")));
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
        _count: { select: { products: { where: { archivedAt: null } } } },
      },
      orderBy: { name: "asc" },
    });
    response.json(shops.map(({ _count, ...shop }) => ({ ...shop, productCount: _count.products })));
  });

  // AI

  router.post("/assistant", aiLimit, async (request, response) => {
    const input = parse(
      z.object({
        message: text,
        history: z.array(z.object({ role: z.enum(["shopper", "assistant"]), text: z.string().max(2000) })).max(12).default([]),
        shownProductIds: z.array(id).max(8).default([]),
      }),
      request.body,
    );
    response.json(await assist(provider, input));
  });

  router.post("/products/:id/explain", aiLimit, async (request, response) => {
    const product = await listedProduct(param(request, "id"));
    response.json(await explain(provider, product).catch(aiUnavailable));
  });

  router.post("/compare", aiLimit, async (request, response) => {
    const { productIds, need } = parse(
      z.object({ productIds: z.array(id).min(2).max(3), need: z.string().trim().max(500).nullish() }),
      request.body,
    );
    const ids = [...new Set(productIds)];
    const products = await findByIds(ids);
    if (ids.length < 2 || products.length !== ids.length) throw new HttpError(404, "Choose two or three listed products");
    response.json(await compare(provider, products, need || null).catch(aiUnavailable));
  });

  // Order requests

  router.get("/orders", requireShopper, async (request, response) => {
    response.json(
      await prisma.orderRequest.findMany({
        where: { telegramUserId: request.shopper!.id },
        select: orderSelect,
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
    if (product.available === false) throw new HttpError(409, "The seller has marked this product as unavailable");

    const shopper = request.shopper!;
    const open = await prisma.orderRequest.findFirst({
      where: { productId: product.id, telegramUserId: shopper.id, status: { in: OPEN_STATUSES } },
      select: { id: true },
    });
    if (open) throw new HttpError(409, "You already have an open request for this product");

    const order = await prisma.orderRequest.create({
      data: {
        productId: product.id,
        telegramUserId: shopper.id,
        shopperName: shopper.name,
        quantity: input.quantity,
        priceEtb: product.priceEtb,
        message: input.message || null,
      },
      select: orderSelect,
    });
    response.status(201).json(order);
  });

  router.post("/orders/:id/cancel", requireShopper, async (request, response) => {
    const where = { id: param(request, "id"), telegramUserId: request.shopper!.id };
    const { count } = await prisma.orderRequest.updateMany({
      where: { ...where, status: { in: OPEN_STATUSES } },
      data: { status: "cancelled" },
    });
    const order = await prisma.orderRequest.findFirst({ where, select: orderSelect });
    if (!order) throw new HttpError(404, "Request not found");
    if (!count) throw new HttpError(409, "The seller has already decided on this request");
    response.json(order);
  });

  // Enquiries

  const ownThread = async (conversationId: string, telegramUserId: string) => {
    const thread = await prisma.conversation.findFirst({ where: { id: conversationId, telegramUserId }, select: shopperThread });
    if (!thread) throw new HttpError(404, "Conversation not found");
    return thread;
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
