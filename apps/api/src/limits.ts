import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { Request } from "express";
import { readShopper } from "./identity.js";

const caller = (request: Request) => {
  const shopper = readShopper(request);
  return shopper ? `shopper:${shopper.id}` : `ip:${ipKeyGenerator(request.ip ?? "")}`;
};

const limiter = (limit: number, minutes: number, keyGenerator: (request: Request) => string) =>
  rateLimit({
    limit,
    windowMs: minutes * 60_000,
    keyGenerator,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests. Please wait a moment and try again." },
  });

export const aiLimit = limiter(20, 5, caller);
export const writeLimit = limiter(40, 5, caller);
export const agentTestLimit = limiter(20, 5, (request) => `seller:${request.seller?.id}`);
export const importLimit = limiter(40, 5, (request) => `seller:${request.seller?.id}`);
export const loginLimit = limiter(10, 15, (request) => {
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  return `${ipKeyGenerator(request.ip ?? "")}:${email}`;
});
