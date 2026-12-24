import type { Content } from "@google/genai";
import { meter, type ChatRequest, type ChatTurn, type JsonRequest, type ModelRoute } from "./provider.js";

type Message =
  | { role: "system" | "user"; content: unknown }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };
type Completion = {
  choices?: { message: { content?: string | null; tool_calls?: { function: { name: string; arguments: string } }[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

export class GroqError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs?: number,
    /** The model wrote plain text although a tool call was required. */
    readonly wroteText = false,
  ) {
    super(`Groq ${status}`);
  }
}

// Gemini refuses a function call without a signature. This documented value marks calls another model made.
const FOREIGN_CALL = "skip_thought_signature_validator";

/** The agent's reply tool. Named here too, because agent code imports the providers. */
const SEND_REPLY = "send_reply";
// Without this the model sometimes writes plain text, which Groq refuses with a 400. That text is never used.
const TOOLS_ONLY = "Every answer must be a tool call. To write to the customer, call send_reply with the message in the customer's language.";

/** The conversation is kept in Gemini's format, so either provider can take the next step. */
export function toMessages(system: string, contents: Content[]): Message[] {
  const messages: Message[] = [{ role: "system", content: system }];
  // Gemini may leave out call ids. Results come back in the order of the calls.
  let waiting: { id: string; name: string }[] = [];
  let count = 0;
  for (const { role, parts = [] } of contents) {
    const text = parts.filter((part) => part.text && !part.thought).map((part) => part.text).join("\n");
    const calls = parts.flatMap(({ functionCall: call }) => (call?.name ? [{ id: `call_${++count}`, name: call.name, args: call.args ?? {} }] : []));
    if (role === "model") {
      waiting = calls;
      messages.push({
        role: "assistant",
        content: text || null,
        ...(calls.length ? { tool_calls: calls.map(({ id, name, args }) => ({ id, type: "function" as const, function: { name, arguments: JSON.stringify(args) } })) } : {}),
      });
      continue;
    }
    for (const { functionResponse: result } of parts) {
      if (!result) continue;
      const index = waiting.findIndex((call) => call.name === result.name);
      if (index < 0) continue;
      const [{ id }] = waiting.splice(index, 1);
      messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(result.response ?? {}) });
    }
    if (text) messages.push({ role: "user", content: text });
  }
  return messages;
}

export class GroqRoute implements ModelRoute {
  constructor(
    readonly name: string,
    private readonly apiKey: string,
    readonly model: string,
    readonly handles: "text" | "photos",
    private readonly baseUrl = "https://api.groq.com/openai/v1",
  ) {}

  private async complete(body: Record<string, unknown>, timeoutMs: number) {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({ model: this.model, reasoning_effort: this.model.includes("gpt-oss") ? "low" : "none", ...body }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // The error text can quote the request, so only the status and code are kept.
    if (!response.ok) {
      const { error } = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
      throw new GroqError(response.status, Number(response.headers.get("retry-after")) * 1000 || undefined, error?.code === "tool_use_failed");
    }
    const { choices, usage: used } = (await response.json()) as Completion;
    meter(this.model, used?.prompt_tokens, used?.completion_tokens);
    return { message: choices?.[0]?.message, tokens: used?.total_tokens ?? 0 };
  }

  async generateJson({ system, input, schema, image }: JsonRequest, timeoutMs: number) {
    const { message } = await this.complete(
      {
        messages: [
          { role: "system", content: system },
          { role: "user", content: image ? [{ type: "text", text: input }, { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } }] : input },
        ],
        response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } },
      },
      timeoutMs,
    );
    if (!message?.content) throw new Error("Groq returned no text");
    return message.content;
  }

  async chat({ system, contents, tools }: ChatRequest, timeoutMs: number): Promise<ChatTurn> {
    const deadline = Date.now() + timeoutMs;
    const body = {
      messages: toMessages(`${system}\n\n${TOOLS_ONLY}`, contents),
      tools: tools.map(({ name, description, parametersJsonSchema }) => ({ type: "function", function: { name, description, parameters: parametersJsonSchema } })),
    };
    const { message, tokens } = await this.complete({ ...body, tool_choice: "required" }, timeoutMs).catch((error: unknown) => {
      const left = deadline - Date.now();
      if (!(error instanceof GroqError && error.wroteText) || left < 500 || !tools.some((tool) => tool.name === SEND_REPLY)) throw error;
      // It was ready to answer. Asking for the reply tool by name gets that answer in a form the safety checks see.
      return this.complete({ ...body, tool_choice: { type: "function", function: { name: SEND_REPLY } } }, left);
    });
    const calls = (message?.tool_calls ?? []).map((call) => ({ name: call.function.name, args: JSON.parse(call.function.arguments || "{}") as Record<string, unknown> }));
    if (!calls.length) throw new Error("Groq returned no tool call");
    return {
      content: { role: "model", parts: calls.map((call, index) => ({ functionCall: call, ...(index ? {} : { thoughtSignature: FOREIGN_CALL }) })) },
      text: "",
      calls,
      tokens,
    };
  }
}
