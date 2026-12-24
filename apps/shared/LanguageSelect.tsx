import { chooseLanguage, languageName, LANGUAGES, t, useLanguage, type Language } from "./i18n";

/** A real select, so keyboards and screen readers work. The green list is `.language-select` in theme.css. */
export default function LanguageSelect({ className }: { className: string }) {
  const language = useLanguage();
  return (
    <select aria-label={t("home.language")} value={language} onChange={(event) => chooseLanguage(event.target.value as Language)} className={`language-select ${className}`}>
      {LANGUAGES.map((item) => (
        <option key={item} value={item} lang={item}>
          {languageName(item)}
        </option>
      ))}
    </select>
  );
}
