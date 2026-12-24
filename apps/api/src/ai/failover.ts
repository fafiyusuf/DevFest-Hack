import { env } from "../env.js";
import { GroqError, GroqRoute } from "./groq.js";
import { GeminiRoute, ProvidersFailedError, type AiProvider, type ChatRequest, type JsonRequest, type ModelRoute } from "./provider.js";

type Limits = { totalMs: number; attemptMs: number };
// The total covers every attempt together, so a person never waits for one key after another.
const FAST: Limits = { totalMs: 12_000, attemptMs: 6_000 };
const THOROUGH: Limits = { totalMs: 20_000, attemptMs: 8_000 };
const REST_MS = 30_000;
const REFUSED_REST_MS = 10 * 60_000;
/** Less time than this is not worth another attempt. */
const MINIMUM_MS = 1_000;

type Failure = { kind: "limited" | "refused" | "down" | "answer" | "request"; label: string; restMs?: number };

/** Decides from the status alone. Provider messages can quote the request or the key. */
function classify(error: unknown): Failure {
  const status = (error as { status?: number })?.status;
  const label = status ? `HTTP ${status}` : (error as Error)?.name || "unknown error";
  if (status === 429) return { kind: "limited", label, restMs: error instanceof GroqError ? error.retryAfterMs : undefined };
  const badKey = status === 400 && /api[ _]key/i.test(String((error as Error).message));
  if (status === 401 || status === 403 || status === 404 || badKey) return { kind: "refused", label };
  // Groq answers 400 when its model wrote an invalid tool call or JSON, and 413 when a request is over its token limit.
  if (error instanceof GroqError && status !== undefined && status < 500) return { kind: "answer", label };
  if (status !== undefined && status < 500) return { kind: "request", label };
  return { kind: "down", label };
}

/** Tries the routes in order until one answers or the time is up. */
export class FailoverProvider implements AiProvider {
  private readonly restsUntil = new Map<string, number>();

  constructor(
    private readonly thorough: ModelRoute[],
    private readonly fast: ModelRoute[],
    private readonly limits = { fast: FAST, thorough: THOROUGH },
  ) {}

  generateJson(request: JsonRequest) {
    const routes = (request.fast ? this.fast : this.thorough).filter((route) => route.handles !== (request.image ? "text" : "photos"));
    return this.run(routes, request.fast ? this.limits.fast : this.limits.thorough, (route, timeoutMs) => route.generateJson(request, timeoutMs));
  }

  chat(request: ChatRequest) {
    return this.run(this.thorough.filter((route) => route.handles !== "photos"), this.limits.thorough, (route, timeoutMs) => route.chat(request, timeoutMs));
  }

  private async run<T>(routes: ModelRoute[], { totalMs, attemptMs }: Limits, attempt: (route: ModelRoute, timeoutMs: number) => Promise<T>): Promise<T> {
    const deadline = Date.now() + totalMs;
    const awake = routes.filter((route) => (this.restsUntil.get(route.name) ?? 0) <= Date.now());
    const downModels = new Set<string>();
    const failures: string[] = [];
    // If everything is resting, trying is still better than giving up.
    for (const route of awake.length ? awake : routes) {
      // Another key does not help when the model itself is down or slow.
      if (downModels.has(route.model)) continue;
      const left = deadline - Date.now();
      if (left < MINIMUM_MS) {
        failures.push("time limit reached");
        break;
      }
      try {
        return await attempt(route, Math.min(left, attemptMs));
      } catch (error) {
        const failure = classify(error);
        failures.push(`${route.name}: ${failure.label}`);
        console.warn(`AI provider failed: ${route.name}, ${failure.label}`);
        // The request itself is wrong, so every Gemini key would refuse it. Another provider may not.
        if (failure.kind === "request" || failure.kind === "down") downModels.add(route.model);
        const rest = (name: string, ms: number) => this.restsUntil.set(name, Date.now() + Math.min(ms, REFUSED_REST_MS));
        if (failure.kind === "limited") rest(route.name, failure.restMs ?? REST_MS);
        if (failure.kind === "refused") rest(route.name, REFUSED_REST_MS);
        if (failure.kind === "down") for (const other of routes) if (other.model === route.model) rest(other.name, REST_MS);
      }
    }
    throw new ProvidersFailedError(`No AI provider answered (${failures.join("; ") || "none can read this request"})`);
  }
}

/** Gemini first, because it writes Amharic and Afaan Oromo better. Groq is the backup. Null without any key. */
export function defaultProvider(): AiProvider | null {
  const gemini = (model: string) => env.geminiApiKeys.map((key, index) => new GeminiRoute(`Gemini key ${index + 1} (${model})`, key, model));
  const groq = (model: string, handles: "text" | "photos") => env.groqApiKeys.map((key, index) => new GroqRoute(`Groq key ${index + 1} (${model})`, key, model, handles));
  const fast = [...gemini(env.fastModel), ...groq(env.groqModel, "text"), ...groq(env.groqVisionModel, "photos")];
  const thorough = env.geminiModel === env.fastModel ? fast : [...gemini(env.geminiModel), ...fast];
  return fast.length ? new FailoverProvider(thorough, fast) : null;
}
