// Measures search against the sample listings: npm run eval -w api
// Voyage's free tier allows 3 calls a minute, so reranking is paced. Set VOYAGE_PACE_MS=0 with a paid key.
import { readFileSync } from "node:fs";
import { retrieve, type Ranked } from "../src/ai/catalogue.js";
import { defaultProvider } from "../src/ai/failover.js";
import { facets, understand } from "../src/ai/shopper.js";
import { search } from "../src/ai/voyage.js";
import { paced } from "./paced.js";
import { prisma } from "../src/db.js";

type Case = { id: string; language: string; query: string; expectAny?: string[]; maxPrice?: number; expectRelaxed?: boolean; expectNone?: boolean };
const cases = JSON.parse(readFileSync(new URL("./retrieval.json", import.meta.url), "utf8")) as Case[];
const pace = Number(process.env.VOYAGE_PACE_MS ?? 21_000);
const provider = paced(defaultProvider()!);

const { categories } = await facets();
const understood = await Promise.all(
  cases.map(async (item) => ({ item, needs: await understand(provider, { history: [], message: item.query }, categories).catch((error: Error) => error) })),
);

const models = search.models;
const queries = understood.flatMap(({ item, needs }) => (needs instanceof Error || needs.unlistedProduct ? [] : [item.query, needs.queryEnglish]));
const patiently = async <T>(action: () => Promise<T>): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, pace));
    }
  }
};
if (models && queries.length) await patiently(() => models.embed(queries, "query"));

// The real scores, printed to choose the relevance threshold.
let scores: number[] = [];
if (models) {
  search.models = {
    embed: (texts, type) => models.embed(texts, type),
    rerank: async (query, documents) => {
      if (pace) await new Promise((resolve) => setTimeout(resolve, pace));
      return (scores = await patiently(() => models.rerank(query, documents)));
    },
  };
}

function judge(item: Case, result: Pick<Ranked, "products" | "weak"> & { relaxed: string[] }) {
  if (item.expectNone) return !result.products.length || result.weak;
  if (item.expectRelaxed) return result.relaxed.length > 0;
  const found = result.products.some((product) => item.expectAny!.includes(product.model ?? ""));
  return found && !result.weak && (!item.maxPrice || result.relaxed.includes("budget") || result.products.every((product) => product.priceEtb <= item.maxPrice!));
}

const tally: Record<string, [number, number]> = {};
let keywordHits = 0;
for (const { item, needs } of understood) {
  if (needs instanceof Error) {
    console.log(`ERROR ${item.id}: ${needs.message}`);
    (tally[item.language] ??= [0, 0])[1]++;
    continue;
  }
  const { unlistedProduct, queryEnglish, ...conditions } = needs;
  scores = [];
  const query = { original: item.query, english: queryEnglish };
  const none = { products: [], weak: false, relaxed: [] as string[], method: "filters" as const };
  const result = unlistedProduct ? none : await retrieve(conditions, query);
  const full = search.models;
  search.models = null;
  const keyword = unlistedProduct ? none : await retrieve(conditions, query);
  search.models = full;
  const ok = judge(item, result);
  if (judge(item, keyword)) keywordHits++;
  const entry = (tally[item.language] ??= [0, 0]);
  if (ok) entry[0]++;
  entry[1]++;
  const top = [...scores].sort((a, b) => b - a).slice(0, 3).map((score) => score.toFixed(2)).join(" ");
  console.log(`${ok ? "ok  " : "MISS"} ${item.id} [${result.method}] "${queryEnglish}" top: ${result.products.map((product) => `${product.model} ${product.priceEtb}`).join("; ") || "nothing"} ${result.relaxed.length ? `relaxed: ${result.relaxed.join(", ")}` : ""} ${top ? `scores: ${top}` : ""}`);
}
console.log("\nHits in the top 5");
for (const [language, [hits, total]] of Object.entries(tally)) console.log(`  ${language}: ${hits}/${total}`);
console.log(`  without Voyage (keywords only): ${keywordHits}/${cases.length}`);
await prisma.$disconnect();
