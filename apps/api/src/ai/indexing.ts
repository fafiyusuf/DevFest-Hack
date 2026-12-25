import crypto from "node:crypto";
import type { Product } from "@prisma/client";
import { prisma } from "../db.js";
import { EMBEDDING_MODEL, search } from "./voyage.js";

export const toVector = (values: number[]) => `[${values.join(",")}]`;

/** Everything that says what a product is. Price and stock are left out: they live in SQL only. */
export function buildSearchText(product: Pick<Product, "name" | "brand" | "model" | "category" | "condition" | "specs" | "description">) {
  const specs = Object.entries((product.specs ?? {}) as Record<string, unknown>).map(([key, value]) =>
    key === "ramGb" ? `${value} GB RAM` : key === "storageGb" ? `${value} GB storage` : key === "cpu" ? String(value) : `${key}: ${value}`,
  );
  return [product.name, product.brand, product.model, product.category, product.condition, ...specs, product.description].filter(Boolean).join(" | ");
}

const hashOf = (text: string) => crypto.createHash("sha256").update(`${EMBEDDING_MODEL}\n${text}`).digest("hex");

/**
 * Embeds a product unless its text is unchanged. Never throws for a model failure: the
 * product stays saved and findable by keyword, and is marked "failed" so it can be retried.
 */
export async function indexProduct(id: string): Promise<"ready" | "failed" | "unchanged"> {
  const product = await prisma.product.findUniqueOrThrow({ where: { id } });
  const text = buildSearchText(product);
  const hash = hashOf(text);
  if (product.embeddingStatus === "ready" && product.contentHash === hash) return "unchanged";
  // The text is stored first, so keyword search works whatever happens next.
  await prisma.$executeRaw`UPDATE "Product" SET "searchText" = ${text} WHERE id = ${id}`;
  try {
    if (!search.models) throw new Error("VOYAGE_API_KEY is not set");
    const [vector] = await search.models.embed([text], "document");
    await prisma.$executeRaw`
      UPDATE "Product" SET embedding = ${toVector(vector)}::vector, "embeddingModel" = ${EMBEDDING_MODEL}, "contentHash" = ${hash}, "embeddingStatus" = 'ready'
      WHERE id = ${id} AND "searchText" = ${text}`;
    return "ready";
  } catch (error) {
    console.error(`Embedding failed for product ${id}:`, (error as Error).message);
    // The old vector describes old text, so it is dropped.
    await prisma.$executeRaw`UPDATE "Product" SET embedding = NULL, "contentHash" = NULL, "embeddingStatus" = 'failed' WHERE id = ${id} AND "searchText" = ${text}`;
    if (search.models) retryLater();
    return "failed";
  }
}

/** Longer than a key over its limit rests, so a retry finds one that works. */
export const retry = { delayMs: 25_000, attempts: 10 };
let waiting: NodeJS.Timeout | null = null;

/** The free limit is a few requests a minute, so confirming many products at once goes over it. What failed is embedded together, in one request. */
export function retryLater(delayMs = retry.delayMs, attempt = 1) {
  if (waiting) return;
  waiting = setTimeout(() => {
    waiting = null;
    backfill().then(
      ({ products }) => products && console.log(`Embedded ${products} products on a later try.`),
      (error: unknown) => {
        console.error("Embedding again failed:", (error as Error).message.slice(0, 80));
        if (attempt < retry.attempts) retryLater(retry.delayMs, attempt + 1);
      },
    );
  }, delayMs);
  waiting.unref();
}

export async function indexKnowledge(id: string) {
  const row = await prisma.knowledge.findUniqueOrThrow({ where: { id } });
  try {
    if (!search.models) throw new Error("VOYAGE_API_KEY is not set");
    const [vector] = await search.models.embed([`${row.question}\n${row.answer}`], "document");
    await prisma.$executeRaw`UPDATE "Knowledge" SET embedding = ${toVector(vector)}::vector, "embeddingStatus" = 'ready' WHERE id = ${id}`;
  } catch (error) {
    console.error(`Embedding failed for knowledge ${id}:`, (error as Error).message);
    await prisma.knowledge.update({ where: { id }, data: { embeddingStatus: "failed" } });
  }
}

/** Embeds everything not ready yet, many texts per call to stay within rate limits. */
export async function backfill() {
  const products = (await prisma.product.findMany({ where: { archivedAt: null } }))
    .map((product) => ({ product, text: buildSearchText(product) }))
    .filter(({ product, text }) => product.embeddingStatus !== "ready" || product.contentHash !== hashOf(text));
  for (const { product, text } of products) await prisma.$executeRaw`UPDATE "Product" SET "searchText" = ${text} WHERE id = ${product.id}`;
  const knowledge = await prisma.knowledge.findMany({ where: { embeddingStatus: { not: "ready" } } });
  if (!search.models) throw new Error("VOYAGE_API_KEY is not set");
  const size = 64;
  for (let start = 0; start < products.length; start += size) {
    const batch = products.slice(start, start + size);
    const vectors = await search.models.embed(batch.map((item) => item.text), "document");
    for (const [index, { product, text }] of batch.entries()) {
      await prisma.$executeRaw`
        UPDATE "Product" SET embedding = ${toVector(vectors[index])}::vector, "embeddingModel" = ${EMBEDDING_MODEL}, "contentHash" = ${hashOf(text)}, "embeddingStatus" = 'ready'
        WHERE id = ${product.id} AND "searchText" = ${text}`;
    }
  }
  for (let start = 0; start < knowledge.length; start += size) {
    const batch = knowledge.slice(start, start + size);
    const vectors = await search.models.embed(batch.map((row) => `${row.question}\n${row.answer}`), "document");
    for (const [index, row] of batch.entries()) {
      await prisma.$executeRaw`UPDATE "Knowledge" SET embedding = ${toVector(vectors[index])}::vector, "embeddingStatus" = 'ready' WHERE id = ${row.id}`;
    }
  }
  return { products: products.length, knowledge: knowledge.length };
}
