import { ProvidersFailedError, type AiProvider } from "../src/ai/provider.js";

/** Keeps live checks inside Gemini's free quota. Set GEMINI_PACE_MS=0 with a paid key. */
export function paced(provider: AiProvider, gapMs = Number(process.env.GEMINI_PACE_MS ?? 4500)): AiProvider {
  let next = Promise.resolve();
  const run = async <T>(action: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      const turn = next;
      next = turn.then(() => new Promise((resolve) => setTimeout(resolve, gapMs)));
      await turn;
      try {
        return await action();
      } catch (error) {
        const status = (error as { status?: number }).status ?? 0;
        if (attempt === 3 || (!(error instanceof ProvidersFailedError) && status !== 429 && status < 500)) throw error;
        next = next.then(() => new Promise((resolve) => setTimeout(resolve, 12_000)));
      }
    }
  };
  return { generateJson: (request) => run(() => provider.generateJson(request)), chat: (request) => run(() => provider.chat(request)) };
}
