import { chooseLanguage, languageName, LANGUAGES, t, useLanguage, type Language } from "./i18n";

/** The phone's or browser's own list. Colours come from each app, because Tailwind only scans the app's files. */
export default function LanguageSelect({ className }: { className: string }) {
  const language = useLanguage();
  return (
    <select aria-label={t("home.language")} value={language} onChange={(event) => chooseLanguage(event.target.value as Language)} className={className}>
      {LANGUAGES.map((item) => (
        <option key={item} value={item} lang={item} style={{ color: "#26302b", background: "#fffdf8" }}>
          {languageName(item)}
        </option>
      ))}
    </select>
  );
}
