import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { groundingSource, unsupportedNumbers } from "../src/ai/grounding.js";
import { AiError, GeminiProvider, runStructured } from "../src/ai/provider.js";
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
    await expect(runStructured(null, { system: "", input: "q", schema })).rejects.toThrow("GEMINI_API_KEY");
  });

  it("sends Gemini a system instruction and a JSON schema", async () => {
    let received: { url?: string; body?: Record<string, any> } = {};
    const server = http.createServer((request, response) => {
      let body = "";
      request.on("data", (chunk) => (body += chunk));
      request.on("end", () => {
        received = { url: request.url, body: JSON.parse(body) };
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: '{"answer":"hi"}' }] } }] }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const provider = new GeminiProvider("key", "test-model", "quick-model", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    await expect(runStructured(provider, { system: "rules", input: "question", schema })).resolves.toEqual({ answer: "hi" });
    server.close();
    expect(received.url).toContain("test-model:generateContent");
    expect(received.body?.systemInstruction.parts[0].text).toBe("rules");
    expect(received.body?.generationConfig.responseMimeType).toBe("application/json");
    expect(JSON.stringify(received.body?.generationConfig)).toContain('"answer"');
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
