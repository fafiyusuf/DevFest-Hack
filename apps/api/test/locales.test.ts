import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unsupportedNumbers } from "../src/ai/grounding.js";
import { guessLanguage } from "../src/i18n.js";

const load = (language: string) => JSON.parse(readFileSync(new URL(`../../shared/locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>;

describe("translations", () => {
  const en = load("en");
  const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((match) => match[0]).sort();

  it.each(["am", "om"])("%s has every key, no empty text and the same placeholders", (language) => {
    const other = load(language);
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(en)) {
      expect(other[key].trim(), key).not.toBe("");
      expect(placeholders(other[key]), key).toEqual(placeholders(text));
    }
  });

  it("guesses the language of a message", () => {
    expect(["ዋጋው ስንት ነው?", "Gatiin isaa meeqa?", "How much is it?"].map(guessLanguage)).toEqual(["am", "om", "en"]);
  });
});

describe("number checks in Amharic and Afaan Oromo", () => {
  const source = '{"priceEtb":38000,"deliveryPolicy":"Costs 200 ETB and takes 2 days"}';

  it("accepts true numbers and rejects invented ones", () => {
    expect(unsupportedNumbers("ዋጋው 38,000 ብር ነው። በ2 ቀን ይደርሳል።", source)).toEqual([]);
    expect(unsupportedNumbers("Gatiin isaa kuma 38, guyyaa 2 keessatti.", source)).toEqual([]);
    expect(unsupportedNumbers("በ30 ሺህ ብር ይሁን", source)).toHaveLength(1);
    expect(unsupportedNumbers("Kuma 30 haa ta'u", source)).toHaveLength(1);
    expect(unsupportedNumbers("10 በመቶ ቅናሽ", source)).toHaveLength(1);
    expect(unsupportedNumbers("guyyaa 5 booda", source)).toHaveLength(1);
  });
});
