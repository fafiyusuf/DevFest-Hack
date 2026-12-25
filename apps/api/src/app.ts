import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";
import type { AiProvider } from "./ai/provider.js";
import { verifyInitData } from "./auth.js";
import { prisma } from "./db.js";
import { env } from "./env.js";
import { handleUpdate, secretMatches } from "./telegram/bot.js";
import { errorHandler, HttpError } from "./http.js";
import { openApiSpec } from "./openapi.js";
import { merchantRoutes } from "./routes/merchant.js";
import { sellerRoutes } from "./routes/seller.js";
import { shopperRoutes } from "./routes/shopper.js";

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export function createApp(provider: AiProvider | null) {
  const app = express();
  app.disable("x-powered-by");
  // "loopback" covers a local tunnel or the Vite proxy. A host's own proxy needs TRUST_PROXY=1.
  app.set("trust proxy", process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : "loopback");
  // Both apps reach the API from their own origin, so other origins are refused unless listed.
  if (env.corsOrigins.length) app.use(cors({ origin: env.corsOrigins }));
  app.use(express.json({ limit: "50kb" }));

  app.use("/api/sample-images", express.static(local("../public/sample-images/"), { maxAge: "7d" }));

  app.get("/api/docs.json", (_request, response) => {
    response.json(openApiSpec);
  });
  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, {
      customSiteTitle: "Gebeya Mini App API",
      swaggerOptions: { persistAuthorization: true, displayRequestDuration: true, docExpansion: "list" },
    }),
  );

  app.get("/api/health", async (_request, response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      response.json({ ok: true });
    } catch {
      response.status(503).json({ ok: false });
    }
  });

  app.get("/api/config", (_request, response) => {
    response.json({ aiConfigured: provider !== null, demoShopper: env.demoShopper });
  });

  app.post("/api/auth/telegram", (request, response) => {
    const parsed = z.object({ initData: z.string() }).safeParse(request.body);
    const user = parsed.success ? verifyInitData(parsed.data.initData, env.botToken) : null;
    if (!user) throw new HttpError(401, "Invalid Telegram init data");
    response.json({ id: user.id, first_name: user.first_name });
  });

  app.post("/api/telegram/webhook", (request, response) => {
    if (!env.botToken || !secretMatches(request.get("x-telegram-bot-api-secret-token"))) throw new HttpError(401, "Unauthorized");
    // Answered first: an agent run can take longer than Telegram waits before sending the update again.
    response.json({ ok: true });
    handleUpdate(provider, request.body).catch((error: unknown) => console.error("Telegram update failed:", (error as Error).message));
  });

  app.use("/api/seller", sellerRoutes(provider));
  app.use("/api/merchant", merchantRoutes());
  app.use("/api", shopperRoutes(provider));
  app.use("/api", () => {
    throw new HttpError(404, "Not found");
  });

  // After `npm run build`, one server can host everything: shoppers at /, sellers at /seller/.
  for (const [path, folder] of [
    ["/seller", local("../../seller/dist/")],
    ["/", local("../../miniapp/dist/")],
  ]) {
    if (existsSync(folder)) app.use(path, express.static(folder));
  }

  app.use(errorHandler);
  return app;
}
