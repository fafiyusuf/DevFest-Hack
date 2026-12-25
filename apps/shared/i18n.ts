import { useSyncExternalStore } from "react";
import am from "./locales/am.json";
import en from "./locales/en.json";
import om from "./locales/om.json";
import so from "./locales/so.json";
import ti from "./locales/ti.json";

/** All bundled locale files. Only UI_LANGUAGES are shown while the others wait for native-speaker review. */
export const LANGUAGES = ["am", "om", "so", "ti", "en"] as const;
export const UI_LANGUAGES = ["am", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
export type TextKey = keyof typeof en;

const texts: Record<Language, Record<TextKey, string>> = { en, am, om, so, ti };
const STORAGE = "gebeya-language";
const isUiLanguage = (value: unknown): value is Language => UI_LANGUAGES.some((language) => language === value);

const stored = (() => {
  try {
    return localStorage.getItem(STORAGE);
  } catch {
    return null;
  }
})();
/** Undefined until the person picks one. Until then the assistant follows the language they write in. */
let chosen: Language | undefined = isUiLanguage(stored) ? stored : undefined;
let current: Language = chosen ?? "en";
const listeners = new Set<() => void>();

function show(language: Language) {
  current = language;
  document.documentElement.lang = language;
  listeners.forEach((listener) => listener());
}
document.documentElement.lang = current;

export const chosenLanguage = () => chosen;
export const languageName = (language: Language) => texts[language]["language.name"];

export function chooseLanguage(language: Language) {
  chosen = language;
  try {
    localStorage.setItem(STORAGE, language);
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
  show(language);
}

/** Telegram's or the browser's own setting. Never overrides a choice. */
export function suggestLanguage(code: string | undefined) {
  const language = code?.slice(0, 2);
  if (!chosen && isUiLanguage(language)) show(language);
}

/** Works anywhere. Components also call `useLanguage` so they redraw on a change. */
export const t = (key: TextKey, values: Record<string, string | number> = {}) =>
  texts[current][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));

export function useLanguage() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
