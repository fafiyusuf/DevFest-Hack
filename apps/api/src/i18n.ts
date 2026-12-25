import { readFileSync } from "node:fs";

/** All bundled locale files. Only UI_LANGUAGES are offered in the apps and bot while the others wait for native-speaker review. */
export const LANGUAGES = ["am", "om", "so", "ti", "en"] as const;
export const UI_LANGUAGES = ["am", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

// The same files the two apps use. The path is right from both src/ and dist/.
const load = (language: Language) =>
  JSON.parse(readFileSync(new URL(`../../shared/locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>;
const texts = Object.fromEntries(LANGUAGES.map((language) => [language, load(language)])) as Record<Language, Record<string, string>>;

export const asLanguage = (value: string | null | undefined): Language => LANGUAGES.find((language) => language === value) ?? "en";

export function t(language: Language, key: string, values: Record<string, string | number> = {}) {
  const text = texts[language][key] ?? texts.en[key];
  if (text === undefined) throw new Error(`Missing text: ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

/** A first guess from the script and common words. For fixed notices when no language was chosen, and to check questions written for an owner. */
export function guessLanguage(text: string): Language {
  if (/\p{Script=Ethiopic}/u.test(text)) {
    // Tigrinya uses letters and short words that Amharic does not.
    return /[ቐ-ቝኣኸ-ኾ]|(?<!\p{L})(እዩ|እያ|እዮም|ናይ|እንታይ|ከመይ|ክንደይ|ድዩ|ዲኹም|ዶ|እዚ|እቲ|ምስ|ንምንታይ)(?!\p{L})/u.test(text) ? "ti" : "am";
  }
  // Checked before Afaan Oromo, because both double their vowels.
  if (/\b(waa(?!['’])|waxaan?|waxay|wuxuu|maxaa|maxay|imisa|immisa|iyo|leh|leeyahay|leedahay|qiimaha|qiimihiisu|qiimo|rabaa|doonayaa|haynaa|haysaa|haysataa|fadlan|mahadsanid|miyaa|sidee|halkee|goorma|yahay|tahay|ahay|heli|jaban|dukaanka|dukaanku|socdaa|socota|geysaan|gaarsiin\w*|ayaa|ayay|ayuu|ma la|ma jir\w*|alaab\w*)\b/i.test(text)) return "so";
  if (/\b(jira|qabda|qabdu|meeqa|gatii|barbaada|akkam|maal|eessa|yoom|nan|kana|keessan|galatoomi|bilbila|waliin|dhufaa)\b/i.test(text)) return "om";
  // Doubled a, i and u are everywhere in Afaan Oromo and almost never in English.
  if ((text.match(/\b\w*(aa|ii|uu)\w*/gi)?.length ?? 0) >= 2) return "om";
  return "en";
}
