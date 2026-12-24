import { env } from "../env.js";

export const EMBEDDING_MODEL = "voyage-4-large";
export const DIMENSIONS = 1024;

export interface SearchModels {
  embed(texts: string[], inputType: "document" | "query"): Promise<number[][]>;
  /** One relevance score per document, in the order the documents were given. */
  rerank(query: string, documents: string[]): Promise<number[]>;
}

/** The free limit is counted per minute. A refused key is left alone for longer. */
const LIMITED_REST_MS = 20_000;
const REFUSED_REST_MS = 10 * 60_000;

export class Voyage implements SearchModels {
  private rerankModel = "rerank-3";
  // The same demo queries come back often, and the free tier allows few calls a minute.
  private readonly vectors = new Map<string, number[]>();
  private readonly rankings = new Map<string, number[]>();

  private readonly restsUntil = new Map<string, number>();
  private next = 0;

  constructor(
    private readonly apiKeys: string[],
    private readonly baseUrl: string,
  ) {}

  /** Keys take turns. One that is over its limit or refused rests while the others carry on. The time limit covers all attempts together. */
  private async post<T>(path: string, body: unknown, timeoutMs = 6000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    const first = this.next++;
    const turns = this.apiKeys.map((_, index) => this.apiKeys[(first + index) % this.apiKeys.length]);
    const awake = turns.filter((key) => (this.restsUntil.get(key) ?? 0) <= Date.now());
    let failure: unknown;
    // If all are resting, only the one that has rested longest is tried: a shopper is waiting, and keyword search still works.
    const rested = [...turns].sort((a, b) => this.restsUntil.get(a)! - this.restsUntil.get(b)!).slice(0, 1);
    for (const key of awake.length ? awake : rested) {
      const left = deadline - Date.now();
      if (failure && left < 500) break;
      try {
        return await this.send<T>(key, path, body, left);
      } catch (error) {
        const status = error instanceof VoyageError ? error.status : 0;
        // Another key does not help when the request is wrong or Voyage itself is down.
        if (![401, 402, 403, 429].includes(status)) throw error;
        failure = error;
        this.restsUntil.set(key, Date.now() + (status === 429 ? LIMITED_REST_MS : REFUSED_REST_MS));
        console.warn(`Voyage key ${this.apiKeys.indexOf(key) + 1} of ${this.apiKeys.length} failed: HTTP ${status}`);
      }
    }
    throw failure;
  }

  private async send<T>(apiKey: string, path: string, body: unknown, timeoutMs: number): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new VoyageError(response.status, (await response.text()).slice(0, 160));
    return (await response.json()) as T;
  }

  private remember<V>(cache: Map<string, V>, key: string, value: V) {
    if (cache.size >= 500) cache.delete(cache.keys().next().value!);
    cache.set(key, value);
  }

  async embed(texts: string[], inputType: "document" | "query") {
    const key = (text: string) => `${inputType}\n${text}`;
    const known = new Map<string, number[]>();
    for (const name of texts.map(key)) if (this.vectors.has(name)) known.set(name, this.vectors.get(name)!);
    const missing = [...new Set(texts)].filter((text) => !known.has(key(text)));
    if (missing.length) {
      const { data } = await this.post<{ data: { index: number; embedding: number[] }[] }>("/embeddings", {
        model: EMBEDDING_MODEL,
        input: missing,
        input_type: inputType,
        output_dimension: DIMENSIONS,
        // A shopper is waiting for a query. A save can take a little longer.
      }, inputType === "query" ? 6000 : 20_000);
      for (const item of data) known.set(key(missing[item.index]), item.embedding);
      if (inputType === "query") for (const [name, vector] of known) this.remember(this.vectors, name, vector);
    }
    return texts.map((text) => known.get(key(text))!);
  }

  async rerank(query: string, documents: string[]): Promise<number[]> {
    const key = JSON.stringify([query, documents]);
    const cached = this.rankings.get(key);
    if (cached) return cached;
    try {
      const { data } = await this.post<{ data: { index: number; relevance_score: number }[] }>("/rerank", { model: this.rerankModel, query, documents });
      const scores = documents.map(() => 0);
      for (const item of data) scores[item.index] = item.relevance_score;
      this.remember(this.rankings, key, scores);
      return scores;
    } catch (error) {
      if (!(error instanceof VoyageError) || error.status !== 400 || this.rerankModel === "rerank-2.5") throw error;
      this.rerankModel = "rerank-2.5";
      return this.rerank(query, documents);
    }
  }
}

export class VoyageError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`Voyage ${status}: ${message}`);
  }
}

/** Held in an object so tests can replace it. Null means keyword search only. */
export const search: { models: SearchModels | null } = {
  models: env.voyageApiKeys.length ? new Voyage(env.voyageApiKeys, env.voyageBaseUrl) : null,
};
