import { existsSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { uploadsConfigured } from "../cloudinary.js";
import { prisma } from "../db.js";
import { HttpError, param, parse } from "../http.js";
import { env } from "../env.js";
import { accountInput, hashPassword, isTaken, isTelegramOnly, requireOwner, requireSeller, requireShopper, saveAccount } from "../identity.js";
import { createLinkToken } from "../links.js";
import { writeLimit } from "../limits.js";
import { createProduct, productInput, updateProduct } from "../products.js";
import { connectChannel, verifyChannel } from "../telegram/channel.js";
import { telegram } from "../telegram/client.js";
import { storePhoto } from "../telegram/snap.js";
import { shopInput, shopSelect } from "./seller.js";

const newShop = shopInput.omit({ agentEnabled: true, description: true }).extend({ account: accountInput.nullish() });
const OPEN = ["review", "changed"];
// A dashboard at another address is trusted. One on this server must have been built.
const dashboardReady = Boolean(process.env.SELLER_URL) || existsSync(new URL("../../../seller/dist/index.html", import.meta.url));

/** Joining as a seller from Telegram, and importing from the shop's own channel. Products, orders and questions use /api/seller. */
export function merchantRoutes() {
  const router = Router();
  router.use(requireShopper);

  router.get("/me", async (request, response) => {
    const member = await prisma.shopMember.findUnique({
      where: { telegramUserId: request.shopper!.id },
      include: { shop: { select: { ...shopSelect, sellers: { select: { email: true }, orderBy: { createdAt: "asc" }, take: 1 }, channel: { select: { username: true, title: true, connectedAt: true } }, _count: { select: { imports: { where: { status: { in: OPEN } } } } } } } },
    });
    const botUsername = (await telegram.client?.botUsername().catch(() => null)) ?? null;
    if (!member) return void response.json({ shop: null, botUsername });
    const { channel, _count, sellers, ...shop } = member.shop;
    const email = member.role === "owner" && sellers[0] && !isTelegramOnly(sellers[0].email) ? sellers[0].email : null;
    response.json({ shop, role: member.role, email, channel, imports: _count.imports, uploadsConfigured: uploadsConfigured(), botUsername });
  });

  router.post("/shops", writeLimit, async (request, response) => {
    const { account, ...data } = parse(newShop, request.body);
    const telegramUserId = request.shopper!.id;
    const sellers = account ? { create: { email: account.email, passwordHash: await hashPassword(account.password) } } : undefined;
    try {
      const shop = await prisma.shop.create({
        // A browser demo shopper has no Telegram chat to write to.
        data: { ...data, ownerTelegramId: /^\d+$/.test(telegramUserId) ? telegramUserId : null, members: { create: { telegramUserId } }, sellers },
        select: shopSelect,
      });
      response.status(201).json(shop);
    } catch (error) {
      if (isTaken(error, "email") && !(await prisma.shopMember.findUnique({ where: { telegramUserId } }))) throw new HttpError(422, "This email already has an account");
      // The membership key allows one shop per account, so a double tap cannot open two.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new HttpError(409, "This Telegram account already has a shop");
      throw error;
    }
  });

  router.use(requireSeller);

  router.put("/account", requireOwner, writeLimit, async (request, response) => {
    const account = parse(accountInput, request.body);
    await saveAccount(request.seller!.shopId, account);
    response.json({ email: account.email });
  });

  /** Opens the dashboard already signed in to this shop. The link works once, for fifteen minutes. */
  router.post("/dashboard-link", requireOwner, writeLimit, async (request, response) => {
    if (!env.sellerUrl || !dashboardReady) throw new HttpError(503, "The dashboard address is not set up");
    response.status(201).json({ url: `${env.sellerUrl}#login/${await createLinkToken(request.seller!.shopId, "login")}` });
  });

  router.post("/channel", requireOwner, writeLimit, async (request, response) => {
    const { username } = parse(z.object({ username: z.string().trim().transform((value) => value.replace(/^(https?:\/\/)?t\.me\/|^@/i, "").replace(/\/$/, "")).pipe(z.string().regex(/^[a-z]\w{3,31}$/i)) }), request.body);
    const { channelId: _channelId, shopId: _shopId, ...channel } = await connectChannel(request.seller!.shopId, username, request.shopper!.id);
    response.status(201).json(channel);
  });

  router.delete("/channel", requireOwner, async (request, response) => {
    const { shopId } = request.seller!;
    await prisma.$transaction([
      prisma.shopChannel.deleteMany({ where: { shopId } }),
      prisma.importCandidate.updateMany({ where: { shopId, status: { in: OPEN } }, data: { status: "dismissed" } }),
    ]);
    response.status(204).end();
  });

  router.get("/imports", async (request, response) => {
    const shopId = request.seller!.shopId;
    const [rows, listed] = await Promise.all([
      prisma.importCandidate.findMany({
        where: { shopId, status: { in: OPEN } },
        select: { id: true, text: true, fields: true, status: true, sourceUrl: true, productId: true, observedAt: true, photoFileId: true },
        orderBy: { observedAt: "desc" },
        take: 50,
      }),
      prisma.product.findMany({ where: { shopId, archivedAt: null }, select: { id: true, name: true, priceEtb: true } }),
    ]);
    const same = (name: unknown) => listed.find((product) => typeof name === "string" && product.name.trim().toLowerCase() === name.trim().toLowerCase());
    response.json(
      rows.map(({ photoFileId, ...row }) => ({
        ...row,
        hasPhoto: photoFileId !== null,
        // A repost has a new message id, so the seller is told instead of listing it twice.
        alreadyListed: row.productId ? null : (same((row.fields as { name?: unknown }).name) ?? null),
      })),
    );
  });

  router.post("/imports/:id/publish", writeLimit, async (request, response) => {
    const { usePhoto, ...data } = parse(productInput.extend({ usePhoto: z.boolean() }), request.body);
    const id = param(request, "id");
    const shopId = request.seller!.shopId;
    const row = await prisma.importCandidate.findFirst({ where: { id, shopId }, include: { product: true } });
    if (!row) throw new HttpError(404, "Post not found");
    const channel = await prisma.shopChannel.findUnique({ where: { shopId } });
    if (channel?.channelId !== row.channelId) throw new HttpError(403, "This channel is no longer connected");
    // Rights may have changed since the channel was connected.
    await verifyChannel(channel.username, request.shopper!.id);

    // Claimed first, so a double tap publishes once.
    const { count } = await prisma.importCandidate.updateMany({ where: { id, status: { in: OPEN } }, data: { status: "published" } });
    if (!count) throw new HttpError(409, "This post was already handled");
    try {
      const photo = usePhoto && row.photoFileId ? await storePhoto(row.photoFileId, shopId) : {};
      const product =
        row.product && !row.product.archivedAt
          ? await updateProduct(row.product.id, { ...data, ...photo, confirmedAt: new Date() })
          : await createProduct(shopId, { ...data, ...photo, origin: "channel", sourceUrl: row.sourceUrl });
      await prisma.importCandidate.update({ where: { id }, data: { productId: product.id } });
      response.status(201).json(product);
    } catch (error) {
      await prisma.importCandidate.update({ where: { id }, data: { status: row.status } });
      throw error;
    }
  });

  router.post("/imports/:id/dismiss", async (request, response) => {
    const { count } = await prisma.importCandidate.updateMany({
      where: { id: param(request, "id"), shopId: request.seller!.shopId, status: { in: OPEN } },
      data: { status: "dismissed" },
    });
    if (!count) throw new HttpError(404, "Post not found");
    response.status(204).end();
  });

  return router;
}
