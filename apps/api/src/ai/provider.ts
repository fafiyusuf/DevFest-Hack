import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { env } from "../env.js";

export class AiError extends Error {}

/** The only thing a model has to do: turn instructions and input into JSON text that fits a schema. */
export interface AiProvider {
  generateJson(request: { system: string; input: string; schema: unknown }): Promise<string>;
}

export class GeminiProvider implements AiProvider {
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
    baseUrl?: string,
  ) {
    this.client = new GoogleGenAI({ apiKey, httpOptions: { timeout: 20_000, ...(baseUrl ? { baseUrl } : {}) } });
  }

  async generateJson({ system, input, schema }: { system: string; input: string; schema: unknown }) {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: input,
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    if (!response.text) throw new Error("Gemini returned no text");
    return response.text;
  }
}

export const defaultProvider = (): AiProvider | null =>
  env.geminiApiKey ? new GeminiProvider(env.geminiApiKey, env.geminiModel) : null;

/**
 * Runs one structured request. `check` returns a problem description when the answer
 * breaks a rule the schema cannot express. The model gets one chance to correct itself.
 */
export async function runStructured<Schema extends z.ZodType>(
  provider: AiProvider | null,
  request: { system: string; input: string; schema: Schema; check?: (output: z.output<Schema>) => string | null },
): Promise<z.output<Schema>> {
  if (!provider) throw new AiError("GEMINI_API_KEY is not set");
  const schema = z.toJSONSchema(request.schema);
  let input = request.input;
  let problem = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const output = request.schema.parse(JSON.parse(await provider.generateJson({ system: request.system, input, schema })));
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
