import { afterEach, expect, it, vi } from "vitest";
import { Voyage } from "../src/ai/voyage.js";

afterEach(() => vi.unstubAllGlobals());

/** Answers each call with the status chosen for its key, and lists the keys in the order they were used. */
function fakeVoyage(status: Record<string, number>) {
  const used: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, { headers }: { headers: { Authorization: string } }) => {
    const key = headers.Authorization.slice(7);
    used.push(key);
    return new Response(JSON.stringify({ data: [{ index: 0, embedding: [1], relevance_score: 0.9 }] }), { status: status[key] ?? 200 });
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return used;
}

it("shares embeddings and reranking between all keys", async () => {
  const used = fakeVoyage({});
  const voyage = new Voyage(["a", "b", "c"], "https://voyage.test");
  await voyage.embed(["one"], "query");
  await voyage.rerank("one", ["doc"]);
  await voyage.embed(["two"], "document");
  await voyage.embed(["three"], "query");
  expect(used).toEqual(["a", "b", "c", "a"]);
});

it("moves on from a limited or refused key and lets it rest", async () => {
  const used = fakeVoyage({ a: 429, b: 401 });
  const voyage = new Voyage(["a", "b", "c"], "https://voyage.test");
  expect(await voyage.embed(["one"], "query")).toEqual([[1]]);
  await voyage.embed(["two"], "query");
  expect(used).toEqual(["a", "b", "c", "c"]);
});

it("makes one attempt while every key is resting", async () => {
  const used = fakeVoyage({ a: 429, b: 429 });
  const voyage = new Voyage(["a", "b"], "https://voyage.test");
  await expect(voyage.embed(["one"], "query")).rejects.toThrow("Voyage 429");
  await expect(voyage.embed(["two"], "query")).rejects.toThrow("Voyage 429");
  expect(used).toHaveLength(3);
});

it("does not repeat a request on every key when Voyage is down", async () => {
  const used = fakeVoyage({ a: 500 });
  await expect(new Voyage(["a", "b"], "https://voyage.test").embed(["one"], "query")).rejects.toThrow("Voyage 500");
  expect(used).toEqual(["a"]);
});
