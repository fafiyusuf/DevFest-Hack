import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { AiError, type AiProvider } from "../ai/provider.js";
import { runAgent } from "../agent/agent.js";
import { indexProduct } from "../ai/indexing.js";
import { deleteImage, isSupportedImage, uploadProductImage, uploadsConfigured } from "../cloudinary.js";
import { sellerReplies, sellerThread } from "../conversations.js";
import { prisma } from "../db.js";
import { HttpError, param, parse } from "../http.js";
import { answerEscalation, saveAnswer, skipSaving } from "../escalations.js";
import { requireOwner, requireSeller, sellerForShop, signIn, signOut, startSession } from "../identity.js";
import { LANGUAGES } from "../i18n.js";
import { createLinkToken, useLinkToken } from "../links.js";
import { agentTestLimit, importLimit, loginLimit } from "../limits.js";
import { decideOrder, OPEN_STATUSES, sellerOrder, updateOrderHandoff } from "../orders.js";
import { startTrial } from "../pro.js";
import { createProduct, optionalText, productInput, sellerProduct, updateProduct } from "../products.js";
import { disconnectChannel, dismissImport, importPage, openImports, publishImport } from "../telegram/channel.js";
import { telegram } from "../telegram/client.js";
import { channelUsername } from "../telegram/publicPage.js";

export const shopInput = z.object({
  name: z.string().trim().min(2).max(80),
  location: optionalText(160),
  description: optionalText(600),
  phone: optionalText(40),
  openingHours: optionalText(160),
  deliveryPolicy: optionalText(600),
  paymentPolicy: optionalText(600),
  returnPolicy: optionalText(600),
  agentEnabled: z.boolean(),
  ownerLanguage: z.enum(LANGUAGES),
});

export const shopSelect = {
  id: true,
  name: true,
  location: true,
  description: true,
  phone: true,
  openingHours: true,
  deliveryPolicy: true,
  paymentPolicy: true,
  returnPolicy: true,
  agentEnabled: true,
  ownerLanguage: true,
  isSample: true,
  proUntil: true,
} as const;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });

export function sellerRoutes(provider: AiProvider | null) {
  const router = Router();

  router.post("/login", loginLimit, async (request, response) => {
    const { email, password } = parse(
      z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().min(1).max(200) }),
      request.body,
    );
    await signIn(email, password, response);
    response.json({ ok: true });
  });

  router.post("/login-link", loginLimit, async (request, response) => {
    const { token } = parse(z.object({ token: z.string().min(10).max(100) }), request.body);
    const shopId = await useLinkToken(token, "login");
    const seller = shopId && (await sellerForShop(shopId));
    if (!seller) throw new HttpError(401, "This link was already used or has expired. Send /login to the bot for a new one.");
    await startSession(seller.id, response);
    response.json({ ok: true });
  });

  router.post("/logout", async (request, response) => {
    await signOut(request, response);
    response.json({ ok: true });
  });

  // Every query below is limited to the signed-in seller's shop. Another shop's record
  // answers 404, the same as one that does not exist.
  router.use(requireSeller);

  router.get("/me", async (request, response) => {
    const shop = await prisma.shop.findUniqueOrThrow({ where: { id: request.seller!.shopId }, select: { ...shopSelect, ownerTelegramId: true } });
    const { ownerTelegramId, ...details } = shop;
    response.json({
      email: request.seller!.email,
      shop: details,
      telegramConnected: ownerTelegramId !== null,
      aiConfigured: provider !== null,
      uploadsConfigured: uploadsConfigured(),
    });
  });

  router.put("/shop", requireOwner, async (request, response) => {
    const data = parse(shopInput, request.body);
    response.json(await prisma.shop.update({ where: { id: request.seller!.shopId }, data, select: shopSelect }));
  });

  router.post("/pro", requireOwner, async (request, response) => {
    const { shopId } = request.seller!;
    await startTrial(shopId);
    response.status(201).json(await prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: shopSelect }));
  });

  /** Opens the bot and connects the owner's Telegram account to this shop. */
  router.post("/telegram-link", requireOwner, async (request, response) => {
    if (!telegram.client) throw new HttpError(503, "The bot needs BOT_TOKEN on the server");
    let username: string;
    try {
      username = await telegram.client.botUsername();
    } catch {
      throw new HttpError(503, "Telegram cannot be reached right now");
    }
    response.json({ url: `https://t.me/${username}?start=connect_${await createLinkToken(request.seller!.shopId, "connect")}` });
  });

  // Products

  const ownProduct = async (id: string, shopId: string) => {
    const product = await prisma.product.findFirst({ where: { id, shopId, archivedAt: null } });
    if (!product) throw new HttpError(404, "Product not found");
    return product;
  };

  router.get("/products", async (request, response) => {
    const products = await prisma.product.findMany({
      where: { shopId: request.seller!.shopId, archivedAt: null },
      select: { ...sellerProduct, _count: { select: { orders: true, conversations: true } } },
      orderBy: { updatedAt: "desc" },
    });
    response.json(products.map(({ _count, ...product }) => ({ ...product, requests: _count.orders, enquiries: _count.conversations })));
  });

  router.post("/products", async (request, response) => {
    const data = parse(productInput, request.body);
    response.status(201).json(await createProduct(request.seller!.shopId, data));
  });

  router.patch("/products/:id", async (request, response) => {
    const data = parse(productInput.partial(), request.body);
    const { id } = await ownProduct(param(request, "id"), request.seller!.shopId);
    // Saving a price or stock status is the seller standing by it now.
    const confirmed = data.priceEtb !== undefined || data.available !== undefined ? { confirmedAt: new Date() } : {};
    response.json(await updateProduct(id, { ...data, ...confirmed }));
  });

  /** "Still correct": price and stock did not change, and shoppers see that it was checked. */
  // Importing from a public Telegram channel. Posts become drafts, and only a confirmed draft becomes a product.

  router.get("/imports", async (request, response) => {
    const { shopId } = request.seller!;
    const channel = await prisma.shopChannel.findUnique({ where: { shopId }, select: { username: true } });
    response.json({ channel: channel?.username ?? null, drafts: await openImports(shopId) });
  });

  router.delete("/channel", requireOwner, async (request, response) => {
    await disconnectChannel(request.seller!.shopId);
    response.status(204).end();
  });

  /** One page of posts per request. The dashboard asks for the next one with `before`. */
  router.post("/imports", importLimit, async (request, response) => {
    const { username, before } = parse(z.object({ username: channelUsername, before: z.number().int().min(2).max(2_147_483_647).optional() }), request.body);
    response.json(await importPage(provider, request.seller!.shopId, username, before));
  });

  router.post("/imports/:id/publish", async (request, response) => {
    const data = parse(productInput.extend({ usePhoto: z.boolean() }), request.body);
    response.status(201).json(await publishImport(param(request, "id"), request.seller!.shopId, data));
  });

  router.post("/imports/:id/dismiss", async (request, response) => {
    await dismissImport(param(request, "id"), request.seller!.shopId);
    response.status(204).end();
  });

  router.post("/products/:id/confirm", async (request, response) => {
    const { id } = await ownProduct(param(request, "id"), request.seller!.shopId);
    response.json(await prisma.product.update({ where: { id }, data: { confirmedAt: new Date() }, select: sellerProduct }));
  });

  router.post("/products/:id/reindex", async (request, response) => {
    const { id } = await ownProduct(param(request, "id"), request.seller!.shopId);
    if ((await indexProduct(id)) === "failed") throw new HttpError(503, "Smart search is not available for this product yet. Try again in a minute.");
    response.json(await prisma.product.findUniqueOrThrow({ where: { id }, select: sellerProduct }));
  });

  // Hidden everywhere, but kept so past requests and enquiries still show what they were about.
  router.delete("/products/:id", async (request, response) => {
    const { id } = await ownProduct(param(request, "id"), request.seller!.shopId);
    await prisma.product.update({ where: { id }, data: { archivedAt: new Date() } });
    response.status(204).end();
  });

  router.post(
    "/products/:id/image",
    async (request, _response, next) => {
      if (!uploadsConfigured()) {
        throw new HttpError(503, "Image upload needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET");
      }
      await ownProduct(param(request, "id"), request.seller!.shopId);
      next();
    },
    (request, response, next) =>
      upload.single("image")(request, response, (error: unknown) => {
        if (error instanceof multer.MulterError) {
          next(new HttpError(400, error.code === "LIMIT_FILE_SIZE" ? "The image must be 5 MB or smaller" : "Send one image file"));
        } else next(error);
      }),
    async (request, response) => {
      if (!request.file || !isSupportedImage(request.file.buffer)) throw new HttpError(400, "Use a JPEG, PNG or WebP image");
      const shopId = request.seller!.shopId;
      const before = await ownProduct(param(request, "id"), shopId);
      const image = await uploadProductImage(request.file.buffer, shopId);
      const product = await prisma.product.update({
        where: { id: before.id },
        data: { imageUrl: image.url, imagePublicId: image.publicId },
        select: sellerProduct,
      });
      if (before.imagePublicId) await deleteImage(before.imagePublicId);
      response.json(product);
    },
  );

  // Order requests

  router.get("/orders", async (request, response) => {
    response.json(
      await prisma.orderRequest.findMany({
        where: { product: { shopId: request.seller!.shopId } },
        select: sellerOrder,
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    );
  });

  router.patch("/orders/:id", async (request, response) => {
    const input = parse(
      z.object({ status: z.enum(["under_review", "confirmed", "rejected", "cancelled"]), sellerNote: optionalText(500).optional() }),
      request.body,
    );
    response.json(await decideOrder(param(request, "id"), request.seller!.shopId, input.status, input.sellerNote));
  });

  router.patch("/orders/:id/handoff", async (request, response) => {
    const { sellerNote } = parse(z.object({ sellerNote: z.string().trim().min(20).max(500) }), request.body);
    response.json(await updateOrderHandoff(param(request, "id"), request.seller!.shopId, sellerNote));
  });

  // Enquiries

  const ownThread = async (id: string, shopId: string) => {
    const thread = await prisma.conversation.findFirst({ where: { id, shopId }, select: sellerThread });
    if (!thread) throw new HttpError(404, "Conversation not found");
    return thread;
  };

  router.get("/conversations", async (request, response) => {
    response.json(
      await prisma.conversation.findMany({
        where: { shopId: request.seller!.shopId },
        select: sellerThread,
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
    );
  });

  // Replying takes over: the agent stays silent until the seller hands the conversation back.
  router.post("/conversations/:id/messages", async (request, response) => {
    const { text } = parse(z.object({ text: z.string().trim().min(1).max(1000) }), request.body);
    const { id } = await ownThread(param(request, "id"), request.seller!.shopId);
    await sellerReplies(id, text);
    response.status(201).json(await ownThread(id, request.seller!.shopId));
  });

  router.patch("/conversations/:id", async (request, response) => {
    const { status } = parse(z.object({ status: z.enum(["seller", "ai"]) }), request.body);
    const { id } = await ownThread(param(request, "id"), request.seller!.shopId);
    await prisma.conversation.update({ where: { id }, data: { status, escalationReason: null } });
    response.json(await ownThread(id, request.seller!.shopId));
  });

  // Questions the agent asked. Answering one resumes the agent, unlike a direct reply.

  router.post("/escalations/:id/answer", async (request, response) => {
    const { text } = parse(z.object({ text: z.string().trim().min(1).max(1000) }), request.body);
    const id = param(request, "id");
    await answerEscalation(provider, id, request.seller!.shopId, text);
    const { conversationId } = await prisma.escalation.findUniqueOrThrow({ where: { id }, select: { conversationId: true } });
    response.json(await ownThread(conversationId, request.seller!.shopId));
  });

  router.post("/escalations/:id/save", async (request, response) => {
    const { save } = parse(z.object({ save: z.boolean() }), request.body);
    const id = param(request, "id");
    if (save) response.json({ result: await saveAnswer(provider, id, request.seller!.shopId) });
    else {
      await skipSaving(id, request.seller!.shopId);
      response.json({ result: "skipped" });
    }
  });

  router.get("/knowledge", async (request, response) => {
    response.json(
      await prisma.knowledge.findMany({
        where: { shopId: request.seller!.shopId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        select: { id: true, question: true, answer: true, kind: true, expiresAt: true, createdAt: true, product: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    );
  });

  router.delete("/knowledge/:id", async (request, response) => {
    const { count } = await prisma.knowledge.deleteMany({ where: { id: param(request, "id"), shopId: request.seller!.shopId } });
    if (!count) throw new HttpError(404, "Answer not found");
    response.status(204).end();
  });

  /** What shoppers looked for across Gebeya Mini App this week without a good match. No shopper is identified. */
  router.get("/demand", async (_request, response) => {
    const rows = await prisma.searchLog.groupBy({
      by: ["wanted"],
      where: { resultCount: 0, wanted: { not: null }, createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) } },
      _count: true,
      orderBy: { _count: { wanted: "desc" } },
      take: 8,
    });
    response.json(rows.map((row) => ({ wanted: row.wanted, searches: row._count })));
  });

  // AI agent

  /** Lets the seller try the agent. Nothing is stored and no customer sees it. */
  router.post("/agent/test", agentTestLimit, async (request, response) => {
    const input = parse(z.object({ question: z.string().trim().min(1).max(1000), productId: z.string().max(64).nullish() }), request.body);
    const shop = await prisma.shop.findUniqueOrThrow({ where: { id: request.seller!.shopId } });
    try {
      const result = await runAgent(provider, { shop, productId: input.productId ?? null, history: [], question: input.question });
      response.json({ text: result.text, escalated: Boolean(result.escalation), reason: result.escalation?.reason ?? null, steps: result.steps });
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      throw new HttpError(503, provider ? "The AI service is unavailable right now" : "The AI agent needs an AI key on the server");
    }
  });

  // Numbers for Overview and Analytics. Each one is counted from stored records.

  router.get("/stats", async (request, response) => {
    const shopId = request.seller!.shopId;
    const listed = { shopId, archivedAt: null };
    const days = 14;
    // Addis Ababa is UTC+3 all year.
    const offset = 3 * 60 * 60 * 1000;
    const dayKey = (time: number) => new Date(time + offset).toISOString().slice(0, 10);
    const keys = Array.from({ length: days }, (_, index) => dayKey(Date.now() - (days - 1 - index) * 86_400_000));
    const since = new Date(new Date(`${keys[0]}T00:00:00Z`).getTime() - offset);

    const [products, stock, orders, openOrders, needsSeller, enquiries, agent, recentOrders, recentThreads, top] = await Promise.all([
      prisma.product.count({ where: listed }),
      prisma.product.groupBy({ by: ["available"], where: listed, _count: true }),
      prisma.orderRequest.groupBy({ by: ["status"], where: { product: { shopId } }, _count: true }),
      prisma.orderRequest.count({ where: { product: { shopId }, status: { in: OPEN_STATUSES } } }),
      prisma.conversation.count({ where: { shopId, status: "needs_seller" } }),
      prisma.conversation.count({ where: { shopId } }),
      prisma.message.groupBy({ by: ["escalated"], where: { role: "agent", conversation: { shopId } }, _count: true }),
      prisma.orderRequest.findMany({ where: { product: { shopId }, createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.conversation.findMany({ where: { shopId, createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.product.findMany({
        where: { ...listed, OR: [{ orders: { some: {} } }, { conversations: { some: {} } }] },
        select: { id: true, name: true, imageUrl: true, priceEtb: true, _count: { select: { orders: true, conversations: true } } },
      }),
    ]);
    const perDay = (rows: { createdAt: Date }[], key: string) => rows.filter((row) => dayKey(row.createdAt.getTime()) === key).length;
    const stockCount = (available: boolean | null) => stock.find((row) => row.available === available)?._count ?? 0;

    response.json({
      products,
      stock: { available: stockCount(true), unavailable: stockCount(false), unconfirmed: stockCount(null) },
      orders: Object.fromEntries(orders.map((row) => [row.status, row._count])),
      openOrders,
      enquiries,
      needsSeller,
      agent: {
        answered: agent.find((row) => !row.escalated)?._count ?? 0,
        escalated: agent.find((row) => row.escalated)?._count ?? 0,
      },
      daily: keys.map((date) => ({ date, orders: perDay(recentOrders, date), enquiries: perDay(recentThreads, date) })),
      topProducts: top
        .map(({ _count, ...product }) => ({ ...product, requests: _count.orders, enquiries: _count.conversations }))
        .sort((a, b) => b.requests + b.enquiries - (a.requests + a.enquiries))
        .slice(0, 5),
    });
  });

  return router;
}
