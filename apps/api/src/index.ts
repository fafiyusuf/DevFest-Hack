import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { verifyInitData } from "./auth.js";

const prisma = new PrismaClient();
const app = express();
app.use(cors());
app.use(express.json());
app.use("/api/sample-images", express.static(fileURLToPath(new URL("../public/sample-images/", import.meta.url))));

const productQuery = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  maxPrice: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe()).optional(),
});

app.get("/api/health", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ ok: true });
  } catch {
    response.status(503).json({ ok: false });
  }
});

app.get("/api/products", async (request, response) => {
  const parsed = productQuery.safeParse(request.query);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid product query" });
    return;
  }

  const { q, category, maxPrice } = parsed.data;
  const products = await prisma.product.findMany({
    where: {
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
      ...(category ? { category: { equals: category, mode: "insensitive" } } : {}),
      ...(maxPrice !== undefined ? { priceEtb: { lte: maxPrice } } : {}),
    },
    include: { shop: true },
    orderBy: { priceEtb: "asc" },
  });
  response.json(products);
});

app.get("/api/products/:id", async (request, response) => {
  const product = await prisma.product.findUnique({
    where: { id: request.params.id },
    include: { shop: true },
  });
  if (!product) {
    response.status(404).json({ error: "Product not found" });
    return;
  }
  response.json(product);
});

app.post("/api/auth/telegram", (request, response) => {
  const parsed = z.object({ initData: z.string() }).safeParse(request.body);
  const user = parsed.success ? verifyInitData(parsed.data.initData, process.env.BOT_TOKEN ?? "") : null;
  if (!user) {
    response.status(401).json({ error: "Invalid Telegram init data" });
    return;
  }
  response.json(user);
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof SyntaxError && "status" in error && error.status === 400) {
    response.status(400).json({ error: "Invalid JSON body" });
    return;
  }
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
