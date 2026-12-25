import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { groundingSource, unsupportedNumbers } from "../src/ai/grounding.js";
import { FailoverProvider } from "../src/ai/failover.js";
import { GroqError, GroqRoute, toMessages } from "../src/ai/groq.js";
import { AiError, GeminiRoute, ProvidersFailedError, runStructured, type ModelRoute } from "../src/ai/provider.js";
import { readNeeds } from "../src/ai/shopper.js";
import { isSupportedImage } from "../src/cloudinary.js";
import { priceStats } from "../src/insights.js";

describe("number grounding", () => {
  const source = groundingSource({ id: "cm99999x", name: "Dell Latitude 5420", priceEtb: 38000, storageGb: 256, delivery: "Costs 200 ETB, takes 2 days" });

  it("accepts numbers from the source in any common format", () => {
    expect(unsupportedNumbers("The Latitude 5420 is 38,000 ETB (38k) with 256GB. Delivery takes 2 days.", source)).toEqual([]);
  });

  it("rejects invented prices, discounts and delivery times", () => {
    expect(unsupportedNumbers("It is 35,000 ETB", source)).toEqual(["35,000"]);
    expect(unsupportedNumbers("You get 10% off", source)).toEqual(["10%"]);
    expect(unsupportedNumbers("Arrives in 3 days", source)).toEqual(["3 days"]);
  });

  it("does not treat digits inside ids as facts", () => {
    expect(unsupportedNumbers("It is 99999 ETB", source)).toEqual(["99999"]);
  });
});

describe("structured requests", () => {
  const schema = z.object({ answer: z.string() });
  vi.spyOn(console, "error").mockImplementation(() => {});

  it("lets the model correct a rejected answer once", async () => {
    const generateJson = vi.fn().mockResolvedValueOnce('{"answer":"bad"}').mockResolvedValueOnce('{"answer":"good"}');
    const check = (output: { answer: string }) => (output.answer === "bad" ? "It was bad." : null);
    await expect(runStructured({ generateJson, chat: vi.fn() }, { system: "", input: "q", schema, check })).resolves.toEqual({ answer: "good" });
    expect(generateJson.mock.calls[1][0].input).toContain("It was bad.");
  });

  it("fails instead of returning an answer that breaks the rules", async () => {
    const generateJson = vi.fn().mockResolvedValue("not json");
    await expect(runStructured({ generateJson, chat: vi.fn() }, { system: "", input: "q", schema })).rejects.toThrow(AiError);
    expect(generateJson).toHaveBeenCalledTimes(2);
    await expect(runStructured(null, { system: "", input: "q", schema })).rejects.toThrow("No AI key");
  });

  it("sends Gemini a system instruction and a JSON schema", async () => {
    let received: { url?: string; body?: Record<string, any>; deadline?: unknown } = {};
    const server = http.createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        received = { url: request.url, body: JSON.parse(body), deadline: request.headers["x-server-timeout"] };
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: '{"answer":"hi"}' }] } }] }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const provider = new FailoverProvider([new GeminiRoute("Gemini", "key", "test-model", `http://127.0.0.1:${(server.address() as AddressInfo).port}`)], []);
    await expect(runStructured(provider, { system: "rules", input: "question", schema })).resolves.toEqual({ answer: "hi" });
    server.close();
    expect(received.url).toContain("test-model:generateContent");
    // Gemini answers 400 to a deadline under 10 seconds, and ours is shorter.
    expect(received.deadline).toBeUndefined();
    expect(received.body?.systemInstruction.parts[0].text).toBe("rules");
    expect(received.body?.generationConfig.responseMimeType).toBe("application/json");
    expect(JSON.stringify(received.body?.generationConfig)).toContain('"answer"');
  });

  it("asks for minimal thinking only from models that accept it", async () => {
    const levels: string[] = [];
    const server = http.createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        levels.push(JSON.parse(body).generationConfig.thinkingConfig.thinkingLevel);
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "{}" }] } }] }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const model of ["gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
      await new GeminiRoute("Gemini", "key", model, url).generateJson({ system: "", input: "q", schema: {}, fast: true }, 5_000);
    }
    server.close();
    expect(levels).toEqual(["MINIMAL", "LOW"]);
  });
});

describe("provider failover", () => {
  const route = (name: string, model: string, answer: () => Promise<string>, handles: ModelRoute["handles"] = "both") => ({ name, model, handles, generateJson: vi.fn(answer), chat: vi.fn() });
  const ok = (text: string) => async () => text;
  const fails = (status?: number, message = "secret-key and the shopper's words") => async () => {
    throw Object.assign(new Error(message), status ? { status } : {});
  };
  const ask = (routes: ModelRoute[], extra: object = {}, limits?: ConstructorParameters<typeof FailoverProvider>[2]) => {
    const provider = new FailoverProvider(routes, routes, limits);
    return { provider, answer: () => provider.generateJson({ system: "", input: "private question", schema: {}, fast: true, ...extra }) };
  };

  it("tries the next key when one is over its limit, and lets that key rest", async () => {
    const [first, second] = [route("G1", "gemini", fails(429)), route("G2", "gemini", ok("two"))];
    const { answer } = ask([first, second]);
    expect(await answer()).toBe("two");
    expect(await answer()).toBe("two");
    expect(first.generateJson).toHaveBeenCalledTimes(1);
  });

  it("skips the other keys of a model that is down", async () => {
    const [first, second, groq] = [route("G1", "gemini", fails(503)), route("G2", "gemini", ok("two")), route("Q", "groq", ok("groq"))];
    expect(await ask([first, second, groq]).answer()).toBe("groq");
    expect(second.generateJson).not.toHaveBeenCalled();
  });

  it("asks a busy model once more before giving up, but not a key without quota", async () => {
    let calls = 0;
    const [busy, empty] = [route("G1", "gemini", async () => (++calls === 1 ? fails(503)() : "back")), route("Q", "groq", fails(429))];
    const limits = { totalMs: 3000, attemptMs: 500, pauseMs: 10 };
    expect(await ask([busy, empty], {}, { fast: limits, thorough: limits }).answer()).toBe("back");
    expect(empty.generateJson).toHaveBeenCalledTimes(1);
  });

  it("stops at the total time limit and is not started again", async () => {
    const slow = (name: string) => {
      const item = route(name, name, ok(""));
      item.generateJson.mockImplementation(((_: unknown, ms: number) => new Promise((_resolve, reject) => setTimeout(() => reject(new Error("timeout")), ms))) as never);
      return item;
    };
    const routes = [slow("a"), slow("b"), slow("c"), slow("d")];
    const { provider } = ask(routes, {}, { fast: { totalMs: 1200, attemptMs: 150 }, thorough: { totalMs: 1200, attemptMs: 150 } });
    const started = Date.now();
    await expect(runStructured(provider, { system: "", input: "q", fast: true, schema: z.object({}) })).rejects.toThrow(ProvidersFailedError);
    expect(Date.now() - started).toBeLessThan(1300);
    expect(routes[3].generateJson).not.toHaveBeenCalled();
    expect(routes[0].generateJson).toHaveBeenCalledTimes(1);
  });

  it("logs who failed, but no key and no message", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = await ask([route("Gemini key 1", "gemini", fails(500)), route("Groq key 1", "groq", fails(401))]).answer().catch((cause: Error) => cause);
    const logged = JSON.stringify(warn.mock.calls) + String(error);
    warn.mockRestore();
    expect(logged).toContain("Gemini key 1, HTTP 500");
    expect(logged).toContain("Groq key 1, HTTP 401");
    expect(logged).not.toMatch(/secret-key|shopper|private/);
  });

  it("sends photos only to models that read them, and text never to the photo model", async () => {
    const routes = [route("text", "a", ok("text"), "text"), route("photos", "b", ok("photos"), "photos")];
    expect(await ask(routes, { image: { mimeType: "image/png", data: "" } }).answer()).toBe("photos");
    expect(await ask(routes).answer()).toBe("text");
  });

  it("carries a conversation from Gemini to Groq", async () => {
    const contents = [
      { role: "user", parts: [{ text: "Hi" }] },
      { role: "model", parts: [{ text: "hidden", thought: true }, { functionCall: { id: "g1", name: "get_product", args: { product_id: "p" } }, thoughtSignature: "s" }] },
      { role: "user", parts: [{ functionResponse: { id: "g1", name: "get_product", response: { price: 5 } } }] },
    ];
    expect(toMessages("rules", contents)).toEqual([
      { role: "system", content: "rules" },
      { role: "user", content: "Hi" },
      { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "get_product", arguments: '{"product_id":"p"}' } }] },
      { role: "tool", tool_call_id: "call_1", content: '{"price":5}' },
    ]);

    let body: Record<string, any> = {};
    const server = http.createServer((request, response) => {
      let text = "";
      request.on("data", (chunk) => (text += chunk));
      request.on("end", () => {
        body = JSON.parse(text);
        response.setHeader("Content-Type", "application/json");
        // Groq refuses plain text. The route then asks for the reply tool by name.
        if (body.tool_choice === "required") {
          response.statusCode = 400;
          return void response.end(JSON.stringify({ error: { code: "tool_use_failed", failed_generation: "Loose text" } }));
        }
        response.end(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: "send_reply", arguments: '{"text":"Hello"}' } }] } }], usage: { total_tokens: 7 } }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const groq = new GroqRoute("Groq", "key", "openai/gpt-oss-120b", "text", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    const turn = await groq.chat({ system: "rules", contents, tools: [{ name: "send_reply", parametersJsonSchema: {} }] }, 2000);
    server.close();
    expect(body).toMatchObject({ tool_choice: { function: { name: "send_reply" } }, tools: [{ function: { name: "send_reply" } }] });
    expect(turn).toMatchObject({ calls: [{ name: "send_reply", args: { text: "Hello" } }], tokens: 7 });
    // Gemini has to accept this turn if it takes over again.
    expect(turn.content.parts?.[0].thoughtSignature).toBeTruthy();
    expect(new GroqError(429).message).toBe("Groq 429");
  });
});

describe("plain search", () => {
  it("reads budget, memory, brand and condition", () => {
    expect(readNeeds("used dell laptop with 16GB RAM under 50k", ["Laptop"], ["Dell", "HP"])).toMatchObject({
      category: "Laptop",
      brand: "Dell",
      maxPriceEtb: 50000,
      minRamGb: 16,
      condition: "used",
    });
    expect(readNeeds("something for school", ["Laptop"], ["Dell"])).toMatchObject({ maxPriceEtb: null, brand: null });
  });
});

describe("price statistics", () => {
  it("needs three comparable listings", () => {
    expect(priceStats([1, 2])).toBeNull();
    expect(priceStats([49000, 45000, 47000])).toEqual({ lowest: 45000, highest: 49000, median: 47000 });
    expect(priceStats([1, 2, 3, 6])?.median).toBe(3);
  });
});

it("recognises images by content", () => {
  expect(isSupportedImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
  expect(isSupportedImage(Buffer.from("<svg onload=alert(1)>"))).toBe(false);
});
