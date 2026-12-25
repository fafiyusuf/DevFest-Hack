import { FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type FunctionDeclaration, type GenerateContentResponse } from "@google/genai";
import { z } from "zod";

export class AiError extends Error {}
/** Every provider was tried within the time limit, so asking again at once is pointless. */
export class ProvidersFailedError extends AiError {}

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

export type ChatRequest = { system: string; contents: Content[]; tools: FunctionDeclaration[] };

export interface AiProvider {
  /** Turns instructions and input into JSON text that fits a schema. */
  generateJson(request: JsonRequest): Promise<string>;
  /** One step of a conversation in which the model may call tools. */
  chat(request: ChatRequest): Promise<ChatTurn>;
}

/** Tokens used since the process started, by model. Output includes thinking, as it is billed. */
export const usage: Record<string, { calls: number; input: number; output: number }> = {};
export function meter(model: string, input = 0, output = 0) {
  const total = (usage[model] ??= { calls: 0, input: 0, output: 0 });
  total.calls++;
  total.input += input;
  total.output += output;
}

/** One model behind one key. It makes a single attempt and leaves retries to FailoverProvider. */
export interface ModelRoute {
  /** For logs. Never holds a key. */
  name: string;
  model: string;
  /** Which requests this model is good for. */
  handles: "text" | "photos" | "both";
  generateJson(request: JsonRequest, timeoutMs: number): Promise<string>;
  chat(request: ChatRequest, timeoutMs: number): Promise<ChatTurn>;
}

// Time limits use an abort signal: Gemini refuses requests whose own timeout is under 10 seconds.
export class GeminiRoute implements ModelRoute {
  readonly handles = "both";
  private readonly client: GoogleGenAI;

  constructor(
    readonly name: string,
    apiKey: string,
    readonly model: string,
    baseUrl?: string,
  ) {
    this.client = new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });
  }

  async generateJson({ system, input, schema, fast, image }: JsonRequest, timeout: number) {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: image ? [{ role: "user", parts: [{ inlineData: image }, { text: input }] }] : input,
      config: {
        abortSignal: AbortSignal.timeout(timeout),
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        // Only the lite models accept MINIMAL. The larger one refuses the whole request.
        thinkingConfig: { thinkingLevel: fast && this.model.includes("lite") ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW },
      },
    });
    this.count(response);
    if (!response.text) throw new Error("Gemini returned no text");
    return response.text;
  }

  async chat({ system, contents, tools }: ChatRequest, timeout: number): Promise<ChatTurn> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents,
      config: {
        abortSignal: AbortSignal.timeout(timeout),
        systemInstruction: system,
        tools: [{ functionDeclarations: tools }],
        // Always a tool call, never loose text: the reply is a tool too, so stray notes cannot reach a customer.
        toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } },
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    this.count(response);
    const content = response.candidates?.[0]?.content;
    if (!content?.parts?.length) throw new Error("Gemini returned no content");
    return {
      content,
      text: content.parts.filter((part) => part.text && !part.thought).map((part) => part.text).join("").trim(),
      calls: content.parts.flatMap(({ functionCall: call }) => (call?.name ? [{ id: call.id, name: call.name, args: call.args ?? {} }] : [])),
      tokens: response.usageMetadata?.totalTokenCount ?? 0,
    };
  }

  private count({ usageMetadata: used }: GenerateContentResponse) {
    meter(this.model, used?.promptTokenCount, (used?.candidatesTokenCount ?? 0) + (used?.thoughtsTokenCount ?? 0));
  }
}

/**
 * Runs one structured request. `check` returns a problem description when the answer
 * breaks a rule the schema cannot express. The model gets one chance to correct itself.
 */
export async function runStructured<Schema extends z.ZodType>(
  provider: AiProvider | null,
  request: Omit<JsonRequest, "schema"> & { schema: Schema; check?: (output: z.output<Schema>) => string | null },
): Promise<z.output<Schema>> {
  if (!provider) throw new AiError("No AI key is set");
  const schema = z.toJSONSchema(request.schema);
  let input = request.input;
  let problem = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const output = request.schema.parse(JSON.parse(await provider.generateJson({ system: request.system, input, schema, fast: request.fast, image: request.image })));
      problem = request.check?.(output) ?? "";
      if (!problem) return output;
    } catch (error) {
      if (error instanceof ProvidersFailedError) throw error;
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
