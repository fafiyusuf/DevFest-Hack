import { ArrowRight, Search, Sparkles } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { conditionLabel, etb } from "../../../shared/format";
import { chooseLanguage, languageName, LANGUAGES, t, useLanguage, type TextKey } from "../../../shared/i18n";
import { api, isPreview, type Product } from "../api";
import ProductCard from "../components/ProductCard";
import { Empty, ErrorNote, Loading, SampleTag } from "../components/ui";
import { useShared } from "../nav";
import { displayName } from "../telegram";
import { useLoad } from "../../../shared/useLoad";

const EXAMPLES: TextKey[] = ["home.example1", "home.example2", "home.example3"];

const FILTERS: { label: TextKey; test: (product: Product) => boolean }[] = [
  { label: "filter.inStock", test: (product) => product.available === true },
  { label: "filter.under", test: (product) => product.priceEtb < 40000 },
  { label: "filter.ram", test: (product) => Number(product.specs.ramGb) >= 16 },
  { label: "filter.new", test: (product) => product.condition === "new" },
];

const chip = (active: boolean) =>
  `min-h-10 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors ${
    active ? "border-forest bg-forest text-surface" : "border-line bg-surface"
  }`;

export default function Home() {
  const { go, sendToAssistant } = useShared();
  const [need, setNeed] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<TextKey[]>([]);
  const language = useLanguage();
  const [shopId, setShopId] = useState("");
  const [category, setCategory] = useState("");
  const products = useLoad(api.products, "products");
  const shops = useLoad(api.shops, "shops");
  const ranges = useLoad(api.priceRanges, "ranges");

  const categories = useMemo(() => [...new Set(products.data?.map((product) => product.category))], [products.data]);
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const tests = FILTERS.filter((filter) => filters.includes(filter.label));
    return (products.data ?? []).filter((product) => {
      const text = [product.name, product.category, product.brand, product.condition, conditionLabel(product.condition), product.shop.name].join(" ").toLowerCase();
      return (
        words.every((word) => text.includes(word)) &&
        tests.every((filter) => filter.test(product)) &&
        (!shopId || product.shop.id === shopId) &&
        (!category || product.category === category)
      );
    });
  }, [products.data, query, filters, shopId, category]);

  function ask(text: string) {
    if (!text.trim()) return;
    sendToAssistant(text);
    go({ name: "assistant" });
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    ask(need);
  };
  const toggle = (label: TextKey) => setFilters((current) => (current.includes(label) ? current.filter((item) => item !== label) : [...current, label]));
  const range = ranges.data?.[0];
  const shop = shops.data?.find((item) => item.id === shopId);

  return (
    <>
      <header className="bg-forest-deep text-ivory">
        <div className="px-4 pt-5 pb-6">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-baseline gap-2 text-[17px] font-bold whitespace-nowrap">
              Gebeya AI <span className="text-sm font-medium opacity-80 max-[430px]:hidden" lang="am">ገበያ</span>
            </p>
            <div role="group" aria-label={t("home.language")} className="flex rounded-full bg-forest p-0.5 text-[13px] font-medium">
              {LANGUAGES.map((item) => (
                <button key={item} type="button" lang={item} aria-pressed={language === item} onClick={() => chooseLanguage(item)} className={`min-h-9 rounded-full px-2 whitespace-nowrap ${language === item ? "bg-ivory text-forest-deep" : ""}`}>
                  {languageName(item)}
                </button>
              ))}
            </div>
          </div>
          <h1 className="mt-5 text-[26px] leading-tight font-semibold text-balance">
            {displayName ? t("home.titleName", { name: displayName }) : t("home.title")}
          </h1>
          <p className="mt-1.5 text-[15px] opacity-85">{t("home.subtitle")}</p>
          <form onSubmit={submit} className="mt-4 flex gap-2 rounded-card bg-surface p-1.5">
            <label htmlFor="need" className="sr-only">
              {t("home.describe")}
            </label>
            <input
              id="need"
              value={need}
              onChange={(event) => setNeed(event.target.value)}
              maxLength={1000}
              enterKeyHint="send"
              placeholder={t("home.placeholder")}
              className="min-w-0 flex-1 bg-transparent px-2.5 text-base text-ink outline-none placeholder:text-muted"
            />
            <button type="submit" disabled={!need.trim()} className="btn-primary px-3.5">
              <Sparkles size={18} /> {t("home.ask")}
            </button>
          </form>
        </div>
        <div className="tibeb" />
      </header>

      <main className="px-4 pt-4">
        {isPreview && <p className="mb-4 rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">{t("home.preview")}</p>}

        {!isPreview && (
          <ul className="space-y-1" aria-label={t("home.examples")}>
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button type="button" onClick={() => ask(t(example))} className="flex min-h-10 w-full items-center gap-2 text-left text-[15px] text-forest">
                  <ArrowRight size={16} className="shrink-0" /> {t(example)}
                </button>
              </li>
            ))}
          </ul>
        )}

        {range && (
          <button
            type="button"
            onClick={() => go({ name: "product", id: range.productId })}
            className="mt-4 block w-full border-y border-line py-3.5 text-left"
          >
            <span className="flex items-center justify-between gap-2 text-sm text-muted">
              {t("home.samePrices")} {range.isSample && <SampleTag />}
            </span>
            <span className="mt-1 block leading-snug">
              {t("home.range", { name: range.name, count: range.count, shops: range.shopCount, low: etb(range.lowest), high: etb(range.highest) })}
            </span>
          </button>
        )}

        <section className="mt-6" aria-labelledby="listings">
          <div className="flex items-baseline justify-between">
            <h2 id="listings" className="text-lg font-semibold">
              {t("home.listings")}
            </h2>
            {products.data && <span className="text-sm text-muted">{t("home.count", { shown: visible.length, total: products.data.length })}</span>}
          </div>
          <div className="relative mt-2">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input
              type="search"
              aria-label={t("home.search")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("home.search")}
              className="field pl-10"
            />
          </div>
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
            {categories.length > 1 &&
              categories.map((item) => (
                <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(category === item ? "" : item)} className={chip(category === item)}>
                  {item}
                </button>
              ))}
            {FILTERS.map(({ label }) => (
              <button key={label} type="button" aria-pressed={filters.includes(label)} onClick={() => toggle(label)} className={chip(filters.includes(label))}>
                {t(label)}
              </button>
            ))}
            {shops.data?.map((item) => (
              <button key={item.id} type="button" aria-pressed={shopId === item.id} onClick={() => setShopId(shopId === item.id ? "" : item.id)} className={chip(shopId === item.id)}>
                {item.name}
              </button>
            ))}
          </div>
          {shop && (
            <p className="mt-3 text-sm text-muted">
              {shop.description} {shop.location}
            </p>
          )}

          {products.loading && <Loading label={t("home.loading")} />}
          {products.error && (
            <div className="mt-4">
              <ErrorNote message={products.error} onRetry={products.reload} />
            </div>
          )}
          {products.data && visible.length === 0 && (
            <Empty
              title={products.data.length ? t("home.noMatch") : t("home.none")}
              text={products.data.length ? t("home.noMatchText") : t("home.noneText")}
            />
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {visible.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
        <footer className="py-8 text-center text-[13px] text-muted">{t("home.footer")}</footer>
      </main>
    </>
  );
}
