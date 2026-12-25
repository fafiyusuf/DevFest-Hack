import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { strangeLetters, unsupportedNumbers } from "../src/ai/grounding.js";
import { guessLanguage, LANGUAGES, UI_LANGUAGES } from "../src/i18n.js";

const load = (language: string) => JSON.parse(readFileSync(new URL(`../../shared/locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>;

describe("translations", () => {
  const en = load("en");
  const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((match) => match[0]).sort();

  it.each(LANGUAGES.filter((language) => language !== "en"))("%s has every key, no empty text and the same placeholders", (language) => {
    const other = load(language);
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(en)) {
      expect(other[key].trim(), key).not.toBe("");
      expect(placeholders(other[key]), key).toEqual(placeholders(text));
    }
  });

  it("tells Somali from Afaan Oromo, and Tigrinya from Amharic", () => {
    const messages = {
      so: ["Waa imisa qiimaha?", "Laptop leh 16 GB ma haysaa?", "Ma la socdaa charger?", "Waxaan rabaa kumbuyuutar jaban"],
      om: ["Laaptooppii kun qarshii meeqa?", "Waa'ee isaa natti himaa, gatiin meeqa?", "Chaarjarii waliin dhufaa?"],
      ti: ["ዋግኡ ክንደይ እዩ?", "ላፕቶፕ ኣሎ ዶ?", "ናብ መቐለ ተብጽሑ ዲኹም?"],
      am: ["ላፕቶፕ አለ?", "ወደ መቀሌ ታደርሳላችሁ?", "ለተማሪ የሚሆን እፈልጋለሁ"],
    };
    for (const [language, texts] of Object.entries(messages)) for (const text of texts) expect(guessLanguage(text), text).toBe(language);
  });

  it("recognises its own texts", () => {
    for (const language of LANGUAGES) for (const key of ["system.askedOwner", "system.passedToSeller", "bot.replyHint"]) expect(guessLanguage(load(language)[key]), `${language} ${key}`).toBe(language);
  });

  it("offers Amharic and English in the UI while keeping draft locale checks for all five", () => {
    expect(UI_LANGUAGES).toEqual(["am", "en"]);
  });

  it("guesses the language of a message", () => {
    expect(["ዋጋው ስንት ነው?", "Gatiin isaa meeqa?", "How much is it?"].map(guessLanguage)).toEqual(["am", "om", "en"]);
  });
});

it("finds letters from another script, unless the shop used them", () => {
  expect(strangeLetters("ዝሰخص ዋጋ", "")).toEqual(["خ", "ص"]);
  expect(strangeLetters("Qiimuhu waa 38,000 ETB. ዋግኡ 38,000 ብር እዩ። Café", "")).toEqual([]);
  expect(strangeLetters("华为 MateBook", "华为 MateBook 14")).toEqual([]);
});

describe("number checks in every language", () => {
  const source = '{"priceEtb":38000,"deliveryPolicy":"Costs 200 ETB and takes 2 days"}';

  it("accepts true numbers and rejects invented ones", () => {
    expect(unsupportedNumbers("ዋጋው 38,000 ብር ነው። በ2 ቀን ይደርሳል።", source)).toEqual([]);
    expect(unsupportedNumbers("Gatiin isaa kuma 38, guyyaa 2 keessatti.", source)).toEqual([]);
    expect(unsupportedNumbers("በ30 ሺህ ብር ይሁን", source)).toHaveLength(1);
    expect(unsupportedNumbers("Kuma 30 haa ta'u", source)).toHaveLength(1);
    expect(unsupportedNumbers("10 በመቶ ቅናሽ", source)).toHaveLength(1);
    expect(unsupportedNumbers("guyyaa 5 booda", source)).toHaveLength(1);
  });

  it("does the same for Somali and Tigrinya", () => {
    expect(unsupportedNumbers("Qiimuhu waa 38 kun oo birr, 2 maalmood gudahood.", source)).toEqual([]);
    expect(unsupportedNumbers("ዋግኡ 38 ሽሕ ብር እዩ፣ ኣብ 2 መዓልቲ ይበጽሕ።", source)).toEqual([]);
    for (const invented of ["30 kun oo birr", "boqolkiiba 10 dhimis", "5 maalmood ka dib", "30 ሽሕ ብር", "10 ሚእታዊት ቅናስ", "ድሕሪ 5 መዓልታት"]) expect(unsupportedNumbers(invented, source), invented).toHaveLength(1);
    // Here "kun" is Afaan Oromo for "this".
    expect(unsupportedNumbers("Gatiin 38,000 kun dhumaa dha", source)).toEqual([]);
  });
});
