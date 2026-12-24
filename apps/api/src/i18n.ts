import { readFileSync } from "node:fs";
import type { Language } from "./ai/shopper.js";

// The same files the two apps use. The path is right from both src/ and dist/.
const load = (language: Language) =>
  JSON.parse(readFileSync(new URL(`../../shared/locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>;
const texts = { en: load("en"), am: load("am"), om: load("om") };

export const LANGUAGES = ["en", "am", "om"] as const;
export const asLanguage = (value: string | null | undefined): Language => (value === "am" || value === "om" ? value : "en");

export function t(language: Language, key: string, values: Record<string, string | number> = {}) {
  const text = texts[language][key] ?? texts.en[key];
  if (text === undefined) throw new Error(`Missing text: ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

/** A first guess from the script and common words. For fixed notices when no language was chosen, and to check questions written for an owner. */
export function guessLanguage(text: string): Language {
  if (/\p{Script=Ethiopic}/u.test(text)) return "am";
  if (/\b(jira|qabda|qabdu|meeqa|gatii|barbaada|akkam|maal|eessa|yoom|nan|kana|keessan|galatoomi|bilbila|waliin|dhufaa)\b/i.test(text)) return "om";
  // Doubled a, i and u are everywhere in Afaan Oromo and almost never in English.
  if ((text.match(/\b\w*(aa|ii|uu)\w*/gi)?.length ?? 0) >= 2) return "om";
  return "en";
}
