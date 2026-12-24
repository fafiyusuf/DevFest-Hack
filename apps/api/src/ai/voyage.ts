import { env } from "../env.js";

export const EMBEDDING_MODEL = "voyage-4-large";
export const DIMENSIONS = 1024;

export interface SearchModels {
  embed(texts: string[], inputType: "document" | "query"): Promise<number[][]>;
  /** One relevance score per document, in the order the documents were given. */
  rerank(query: string, documents: string[]): Promise<number[]>;
}

export class Voyage implements SearchModels {
  private rerankModel = "rerank-3";
  // The same demo queries come back often, and the free tier allows few calls a minute.
  private readonly vectors = new Map<string, number[]>();
  private readonly rankings = new Map<string, number[]>();

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
  ) {}

  private async post<T>(path: string, body: unknown, timeoutMs = 6000): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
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
  models: env.voyageApiKey ? new Voyage(env.voyageApiKey, env.voyageBaseUrl) : null,
};
