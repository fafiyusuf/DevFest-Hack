import crypto from "node:crypto";
import { promisify } from "node:util";
import { Prisma } from "@prisma/client";
import type { CookieOptions, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { verifyInitData } from "./auth.js";
import { prisma } from "./db.js";
import { env, isProduction } from "./env.js";
import { HttpError } from "./http.js";

type Shopper = { id: string; name: string };
type SellerIdentity = { id: string; shopId: string; email: string | null; role: "owner" | "staff" };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      shopper?: Shopper;
      seller?: SellerIdentity;
    }
  }
}

// Shoppers: signed Telegram initData travels with every request, so no session is stored.

export function readShopper(request: Request): Shopper | null {
  if (request.shopper) return request.shopper;
  const [scheme, initData] = (request.headers.authorization ?? "").split(/ (.*)/s);
  if (scheme === "tma" && initData) {
    const user = verifyInitData(initData, env.botToken);
    if (user) return (request.shopper = { id: String(user.id), name: user.first_name.slice(0, 80) });
  }
  const demoId = request.headers["x-demo-shopper"];
  if (env.demoShopper && typeof demoId === "string" && /^[a-z0-9-]{8,40}$/.test(demoId)) {
    return (request.shopper = { id: `demo:${demoId}`, name: "Demo shopper" });
  }
  return null;
}

export const requireShopper: RequestHandler = (request, _response, next) => {
  if (!readShopper(request)) throw new HttpError(401, "Open Gebeya Mini App inside Telegram to continue");
  next();
};

// Sellers: a Telegram account that belongs to a shop, or email and password followed by an
// opaque session token in an httpOnly cookie.

const scrypt = promisify<string, Buffer, number, Buffer>(crypto.scrypt);
const COOKIE = "gebeya_seller";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const cookieOptions: CookieOptions = { httpOnly: true, sameSite: "lax", secure: isProduction, path: "/api" };
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

export async function hashPassword(password: string) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const expected = Buffer.from(hash ?? "", "hex");
  const given = await scrypt(password, Buffer.from(salt ?? "", "hex"), 64);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// Checked when the email is unknown, so response time does not reveal which emails exist.
const decoyHash = hashPassword(crypto.randomUUID());

export async function signIn(email: string, password: string, response: Response) {
  const seller = await prisma.seller.findUnique({ where: { email } });
  const matches = await passwordMatches(password, seller?.passwordHash ?? (await decoyHash));
  if (!seller || !matches || isTelegramOnly(email)) throw new HttpError(401, "Email or password is incorrect");

  await startSession(seller.id, response);
}

export const accountInput = z.object({
  email: z.string().trim().toLowerCase().max(200).pipe(z.email()),
  password: z.string().min(8).max(200),
});

export const isTaken = (error: unknown, field: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && String(error.meta?.target).includes(field);

/** Sets the email and password of the shop's own dashboard account. An email used by another account is refused, never joined. */
export async function saveAccount(shopId: string, { email, password }: z.infer<typeof accountInput>) {
  const { id } = await sellerForShop(shopId);
  const passwordHash = await hashPassword(password);
  try {
    // Anyone signed in with the old password has to sign in again.
    await prisma.$transaction([
      prisma.seller.update({ where: { id }, data: { email, passwordHash } }),
      prisma.sellerSession.deleteMany({ where: { sellerId: id } }),
    ]);
  } catch (error) {
    if (isTaken(error, "email")) throw new HttpError(422, "This email already has an account");
    throw error;
  }
}

export async function startSession(sellerId: string, response: Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  await prisma.sellerSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.sellerSession.create({
    data: { tokenHash: sha256(token), sellerId, expiresAt: new Date(Date.now() + SESSION_MS) },
  });
  response.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
}

function sessionToken(request: Request) {
  const cookie = (request.headers.cookie ?? "").split("; ").find((entry) => entry.startsWith(`${COOKIE}=`));
  return cookie?.slice(COOKIE.length + 1);
}

export async function signOut(request: Request, response: Response) {
  const token = sessionToken(request);
  if (token) await prisma.sellerSession.deleteMany({ where: { tokenHash: sha256(token) } });
  response.clearCookie(COOKIE, cookieOptions);
}

/** Shops opened in Telegram have no email account. This one only holds sessions from /login and has no usable password. */
export const isTelegramOnly = (email: string) => email.startsWith("telegram:");
export async function sellerForShop(shopId: string) {
  const existing = await prisma.seller.findFirst({ where: { shopId }, orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  const email = `telegram:${shopId}`;
  return prisma.seller.upsert({ where: { email }, create: { shopId, email, passwordHash: await hashPassword(crypto.randomUUID()) }, update: {} });
}

export const requireSeller: RequestHandler = async (request, _response, next) => {
  // The Mini App signs every request. The shop always comes from the membership, never from the request.
  const shopper = readShopper(request);
  if (shopper) {
    const member = await prisma.shopMember.findUnique({ where: { telegramUserId: shopper.id } });
    if (!member) throw new HttpError(403, "This Telegram account has no shop");
    request.seller = { id: `telegram:${shopper.id}`, shopId: member.shopId, email: null, role: member.role === "owner" ? "owner" : "staff" };
    return next();
  }
  const token = sessionToken(request);
  const session = token
    ? await prisma.sellerSession.findUnique({
        where: { tokenHash: sha256(token) },
        include: { seller: { select: { id: true, shopId: true, email: true } } },
      })
    : null;
  if (!session || session.expiresAt < new Date()) throw new HttpError(401, "Please sign in");
  const { email, ...seller } = session.seller;
  request.seller = { ...seller, email: isTelegramOnly(email) ? null : email, role: "owner" };
  next();
};

export const requireOwner: RequestHandler = (request, _response, next) => {
  if (request.seller?.role !== "owner") throw new HttpError(403, "Only the shop owner can do this");
  next();
};
