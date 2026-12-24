import { FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type FunctionDeclaration, type GenerateContentResponse } from "@google/genai";
import { z } from "zod";
import { env } from "../env.js";

export class AiError extends Error {}

export type JsonRequest = {
  system: string;
  input: string;
  schema: unknown;
  /** Uses the quick model. For steps a person is waiting on. */
  fast?: boolean;
  image?: { mimeType: string; data: string };
};
export type ToolCall = { id?: string; name: string; args: Record<string, unknown> };
/** `content` goes back into the next request untouched, so the model's thought signatures survive. */
export type ChatTurn = { content: Content; text: string; calls: ToolCall[]; tokens: number };

export interface AiProvider {
  /** Turns instructions and input into JSON text that fits a schema. */
  generateJson(request: JsonRequest): Promise<string>;
  /** One step of a conversation in which the model may call tools. */
  chat(request: { system: string; contents: Content[]; tools: FunctionDeclaration[] }): Promise<ChatTurn>;
}

/** Busy, over quota or too slow. Another model may still answer. */
const isTemporary = (error: unknown) => {
  const status = (error as { status?: number })?.status;
  return status === undefined || status === 429 || status >= 500;
};
/** Tokens used since the process started, by model. Output includes thinking, as it is billed. */
export const usage: Record<string, { calls: number; input: number; output: number }> = {};
function meter(model: string, data?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }) {
  const total = (usage[model] ??= { calls: 0, input: 0, output: 0 });
  total.calls++;
  total.input += data?.promptTokenCount ?? 0;
  total.output += (data?.candidatesTokenCount ?? 0) + (data?.thoughtsTokenCount ?? 0);
}

const MAIN_TIMEOUT_MS = 12_000;
const COOL_DOWN_MS = 30_000;

export class GeminiProvider implements AiProvider {
  private readonly client: GoogleGenAI;
  private mainRestsUntil = 0;

  constructor(
    apiKey: string,
    private readonly model: string,
    private readonly fastModel: string,
    baseUrl?: string,
  ) {
    this.client = new GoogleGenAI({ apiKey, httpOptions: { timeout: 25_000, ...(baseUrl ? { baseUrl } : {}) } });
  }

  /** Tries the main model, then the quick one. After a failure the main model rests, so people do not wait for it again. */
  private async withFallback(call: (model: string, timeout: number) => Promise<GenerateContentResponse>, fast = false) {
    const run = async (model: string, timeout: number) => {
      const response = await call(model, timeout);
      meter(model, response.usageMetadata);
      return response;
    };
    if (!fast && this.model !== this.fastModel && Date.now() >= this.mainRestsUntil) {
      try {
        return await run(this.model, MAIN_TIMEOUT_MS);
      } catch (error) {
        if (!isTemporary(error)) throw error;
        this.mainRestsUntil = Date.now() + COOL_DOWN_MS;
        console.warn(`${this.model} is unavailable, using ${this.fastModel}.`);
      }
    }
    return run(this.fastModel, 20_000);
  }

  async generateJson({ system, input, schema, fast, image }: JsonRequest) {
    const response = await this.withFallback((model, timeout) => this.client.models.generateContent({
      model,
      contents: image ? [{ role: "user", parts: [{ inlineData: image }, { text: input }] }] : input,
      config: {
        httpOptions: { timeout },
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        thinkingConfig: { thinkingLevel: fast ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
      },
    }), fast);
    if (!response.text) throw new Error("Gemini returned no text");
    return response.text;
  }

  async chat({ system, contents, tools }: { system: string; contents: Content[]; tools: FunctionDeclaration[] }): Promise<ChatTurn> {
    const response = await this.withFallback((model, timeout) => this.client.models.generateContent({
      model,
      contents,
      config: {
        httpOptions: { timeout },
        systemInstruction: system,
        tools: [{ functionDeclarations: tools }],
        // Always a tool call, never loose text: the reply is a tool too, so stray notes cannot reach a customer.
        toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }));
    const content = response.candidates?.[0]?.content;
    if (!content?.parts?.length) throw new Error("Gemini returned no content");
    return {
      content,
      text: content.parts.filter((part) => part.text && !part.thought).map((part) => part.text).join("").trim(),
      calls: content.parts.flatMap(({ functionCall: call }) => (call?.name ? [{ id: call.id, name: call.name, args: call.args ?? {} }] : [])),
      tokens: response.usageMetadata?.totalTokenCount ?? 0,
    };
  }
}

export const defaultProvider = (): AiProvider | null =>
  env.geminiApiKey ? new GeminiProvider(env.geminiApiKey, env.geminiModel, env.fastModel) : null;

/**
 * Runs one structured request. `check` returns a problem description when the answer
 * breaks a rule the schema cannot express. The model gets one chance to correct itself.
 */
export async function runStructured<Schema extends z.ZodType>(
  provider: AiProvider | null,
  request: Omit<JsonRequest, "schema"> & { schema: Schema; check?: (output: z.output<Schema>) => string | null },
): Promise<z.output<Schema>> {
  if (!provider) throw new AiError("GEMINI_API_KEY is not set");
  const schema = z.toJSONSchema(request.schema);
  let input = request.input;
  let problem = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const output = request.schema.parse(JSON.parse(await provider.generateJson({ system: request.system, input, schema, fast: request.fast, image: request.image })));
      problem = request.check?.(output) ?? "";
      if (!problem) return output;
    } catch (error) {
      // Only the message is kept: provider errors can carry the full request.
      problem = error instanceof z.ZodError || error instanceof SyntaxError ? "The answer did not match the schema." : `Provider error: ${String((error as Error)?.message).slice(0, 200)}`;
    }
    if (!problem.startsWith("Provider error")) {
      input = `${request.input}\n\nYour previous answer was rejected: ${problem} Answer again and fix this.`;
    }
  }
  console.error("AI request failed:", problem);
  throw new AiError(problem);
}
