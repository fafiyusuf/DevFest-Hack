import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { AiError, type AiProvider } from "../ai/provider.js";
import { answerForShop } from "../ai/sellerAgent.js";
import { deleteImage, isSupportedImage, uploadProductImage, uploadsConfigured } from "../cloudinary.js";
import { sellerThread } from "../conversations.js";
import { prisma } from "../db.js";
import { HttpError, param, parse } from "../http.js";
import { requireSeller, signIn, signOut } from "../identity.js";
import { agentTestLimit, loginLimit } from "../limits.js";
import { OPEN_STATUSES, SELLER_MOVES } from "../orders.js";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);

const productInput = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  brand: optionalText(60),
  model: optionalText(80),
  priceEtb: z.number().int().min(1).max(1_000_000_000),
  condition: z.enum(["new", "used", "refurbished"]),
  available: z.boolean().nullable(),
  description: optionalText(2000),
  specs: z
    .record(z.string().trim().min(1).max(40), z.union([z.number().min(0).max(1_000_000_000), z.string().trim().min(1).max(120)]))
    .refine((specs) => Object.keys(specs).length <= 20, "Use at most 20 specifications"),
});

const shopInput = z.object({
  name: z.string().trim().min(2).max(80),
  location: optionalText(160),
  description: optionalText(600),
  phone: optionalText(40),
  openingHours: optionalText(160),
  deliveryPolicy: optionalText(600),
  paymentPolicy: optionalText(600),
  returnPolicy: optionalText(600),
  agentEnabled: z.boolean(),
});

const productSelect = {
  id: true,
  name: true,
  category: true,
  brand: true,
  model: true,
  priceEtb: true,
  condition: true,
  specs: true,
  description: true,
  imageUrl: true,
  available: true,
  isSample: true,
  createdAt: true,
  updatedAt: true,
} as const;

const orderSelect = {
  id: true,
  shopperName: true,
  quantity: true,
  priceEtb: true,
  message: true,
  status: true,
  sellerNote: true,
  createdAt: true,
  updatedAt: true,
  product: { select: { id: true, name: true, imageUrl: true, priceEtb: true, available: true, isSample: true } },
} as const;

const shopSelect = {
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
  isSample: true,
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

  router.post("/logout", async (request, response) => {
    await signOut(request, response);
    response.json({ ok: true });
  });

  // Every query below is limited to the signed-in seller's shop. Another shop's record
  // answers 404, the same as one that does not exist.
  router.use(requireSeller);

  router.get("/me", async (request, response) => {
    const shop = await prisma.shop.findUniqueOrThrow({ where: { id: request.seller!.shopId }, select: shopSelect });
    response.json({
      email: request.seller!.email,
      shop,
      aiConfigured: provider !== null,
      uploadsConfigured: uploadsConfigured(),
    });
  });

  router.put("/shop", async (request, response) => {
    const data = parse(shopInput, request.body);
    response.json(await prisma.shop.update({ where: { id: request.seller!.shopId }, data, select: shopSelect }));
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
      select: { ...productSelect, _count: { select: { orders: true, conversations: true } } },
      orderBy: { updatedAt: "desc" },
    });
    response.json(products.map(({ _count, ...product }) => ({ ...product, requests: _count.orders, enquiries: _count.conversations })));
  });

  router.post("/products", async (request, response) => {
    const data = parse(productInput, request.body);
    const { isSample } = await prisma.shop.findUniqueOrThrow({ where: { id: request.seller!.shopId }, select: { isSample: true } });
    const product = await prisma.product.create({
      // A sample shop only has sample listings, whoever adds them.
      data: { ...data, isSample, shopId: request.seller!.shopId },
      select: productSelect,
    });
    response.status(201).json(product);
  });

  router.patch("/products/:id", async (request, response) => {
    const data = parse(productInput.partial(), request.body);
    const { id } = await ownProduct(param(request, "id"), request.seller!.shopId);
    response.json(await prisma.product.update({ where: { id }, data, select: productSelect }));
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
        select: productSelect,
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
        select: orderSelect,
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
    const where = { id: param(request, "id"), product: { shopId: request.seller!.shopId } };
    // The allowed starting statuses are part of the update, so two simultaneous decisions cannot both win.
    const { count } = await prisma.orderRequest.updateMany({
      where: { ...where, status: { in: SELLER_MOVES[input.status] } },
      data: { status: input.status, ...(input.sellerNote !== undefined ? { sellerNote: input.sellerNote } : {}) },
    });
    const order = await prisma.orderRequest.findFirst({ where, select: orderSelect });
    if (!order) throw new HttpError(404, "Request not found");
    if (!count) throw new HttpError(409, `This request is already ${order.status.replace("_", " ")}`);
    response.json(order);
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
    await prisma.conversation.update({
      where: { id },
      data: { status: "seller", escalationReason: null, updatedAt: new Date(), messages: { create: { role: "seller", text } } },
    });
    response.status(201).json(await ownThread(id, request.seller!.shopId));
  });

  router.patch("/conversations/:id", async (request, response) => {
    const { status } = parse(z.object({ status: z.enum(["seller", "ai"]) }), request.body);
    const { id } = await ownThread(param(request, "id"), request.seller!.shopId);
    await prisma.conversation.update({ where: { id }, data: { status, escalationReason: null } });
    response.json(await ownThread(id, request.seller!.shopId));
  });

  // AI agent

  /** Lets the seller try the agent. Nothing is stored and no customer sees it. */
  router.post("/agent/test", agentTestLimit, async (request, response) => {
    const input = parse(z.object({ question: z.string().trim().min(1).max(1000), productId: z.string().max(64).nullish() }), request.body);
    const shop = await prisma.shop.findUniqueOrThrow({ where: { id: request.seller!.shopId } });
    try {
      response.json(await answerForShop(provider, { shop, productId: input.productId ?? null, history: [], question: input.question }));
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      throw new HttpError(503, provider ? "The AI service is unavailable right now" : "The AI agent needs GEMINI_API_KEY on the server");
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
