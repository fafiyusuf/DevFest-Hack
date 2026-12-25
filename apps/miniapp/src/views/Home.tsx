import { ArrowUp, ChevronRight, PackageSearch, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { channelOf, conditionLabel } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import LanguageSelect from "../../../shared/LanguageSelect";
import { api, isPreview, type Product } from "../api";
import ProductCard from "../components/ProductCard";
import PriceRangeBar from "../components/PriceRangeBar";
import { CardSkeletons, Channel, Empty, ErrorNote, SampleTag, Sheet, ShopMark, ShopName } from "../components/ui";
import { useShared } from "../nav";
import { suggestions } from "../suggestions";
import { displayName } from "../telegram";
import { useLoad } from "../../../shared/useLoad";

const FILTERS: { label: TextKey; test: (product: Product) => boolean }[] = [
  { label: "filter.inStock", test: (product) => product.available === true },
  { label: "filter.under", test: (product) => product.priceEtb < 40000 },
  { label: "filter.ram", test: (product) => Number(product.specs.ramGb) >= 16 },
  { label: "filter.new", test: (product) => product.condition === "new" },
];

/** Pro shops take turns: one product per shop, then the next, and another shop starts every hour. */
function featuredFrom(products: Product[]) {
  const shops = new Map<string, Product[]>();
  for (const product of products) if (product.shop.pro && product.available !== false) shops.set(product.shop.id, [...(shops.get(product.shop.id) ?? []), product]);
  const lists = [...shops.values()];
  const first = lists.length ? Math.floor(Date.now() / 3_600_000) % lists.length : 0;
  const turns = [...lists.slice(first), ...lists.slice(0, first)];
  return Array.from({ length: 8 }, (_, round) => turns.flatMap((list) => list.slice(round, round + 1))).flat().slice(0, 8);
}

export default function Home() {
  const { go, sendToAssistant } = useShared();
  const [need, setNeed] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<TextKey[]>([]);
  const [shopId, setShopId] = useState("");
  const [category, setCategory] = useState("");
  const [filtering, setFiltering] = useState(false);
  const products = useLoad(api.products, "products");
  const shops = useLoad(api.shops, "shops");
  const ranges = useLoad(api.priceRanges, "ranges");

  const featured = useMemo(() => featuredFrom(products.data ?? []), [products.data]);
  const categories = useMemo(() => [...new Set(products.data?.map((product) => product.category))], [products.data]);
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const tests = FILTERS.filter((filter) => filters.includes(filter.label));
    return (products.data ?? []).filter((product) => {
      const text = [product.name, product.category, product.brand, product.condition, conditionLabel(product.condition), product.shop.name, channelOf(product.sourceUrl), product.shop.channel].join(" ").toLowerCase();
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
    sendToAssistant(text, true);
    go({ name: "assistant" });
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    ask(need);
  };
  const toggle = (label: TextKey) => setFilters((current) => (current.includes(label) ? current.filter((item) => item !== label) : [...current, label]));
  const range = ranges.data?.[0];
  const active = filters.length + (shopId ? 1 : 0) + (query.trim() ? 1 : 0);
  function clear() {
    setQuery("");
    setFilters([]);
    setShopId("");
    setCategory("");
  }

  return (
    <>
      <header className="relative overflow-hidden bg-forest-deep text-ivory">
        <div aria-hidden="true" className="weave animate-weave absolute inset-0 opacity-20 [mask-image:linear-gradient(200deg,black,transparent_65%)]" />
        <div className="relative mx-auto max-w-6xl px-4 pt-4 pb-6 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-baseline gap-2 text-[17px] font-bold whitespace-nowrap">
              Gebeya Mini App <span className="text-sm font-medium text-saffron" lang="am">ገበያ</span>
            </p>
            <LanguageSelect className="min-h-11 rounded-full border border-ivory/25 bg-forest px-3 text-sm font-medium text-ivory" />
          </div>
          <h1 className="mt-7 max-w-2xl text-[32px] leading-[1.1] font-bold tracking-tight text-balance sm:text-[38px]">
            {displayName ? t("home.titleName", { name: displayName }) : t("home.title")}
          </h1>
          <form onSubmit={submit} className="mt-5 flex max-w-2xl items-center gap-2 rounded-full bg-surface p-1.5 pl-4 shadow-float">
            <Sparkles size={20} className="shrink-0 text-forest" aria-hidden="true" />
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
              className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted"
            />
            <button type="submit" disabled={!need.trim()} aria-label={t("home.ask")} className="grid size-12 shrink-0 place-items-center rounded-full bg-saffron text-ink transition duration-150 active:scale-90 disabled:bg-line disabled:text-muted">
              <ArrowUp size={22} strokeWidth={2.4} />
            </button>
          </form>
          {!isPreview && (
            <ul className="no-scrollbar -mx-4 mt-4 flex min-h-11 gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" aria-label={t("home.examples")}>
              {suggestions(products.data).map((example) => (
                <li key={example} className="shrink-0">
                  <button type="button" onClick={() => ask(example)} className="min-h-11 rounded-full border border-ivory/25 bg-forest/80 px-4 text-sm font-medium whitespace-nowrap transition duration-150 active:scale-[0.97]">
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="tibeb animate-weave" />
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
        {isPreview && <p className="mb-4 rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">{t("home.preview")}</p>}

        {featured.length > 0 && !active && !category && (
          <section aria-labelledby="featured" className="mb-6">
            <h2 id="featured" className="text-xl font-bold">
              {t("home.featured")}
            </h2>
            <p className="text-[13px] text-muted">{t("home.featuredText")}</p>
            <ul className="no-scrollbar -mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6">
              {featured.map((product) => (
                <li key={product.id} className="flex w-44 shrink-0 *:w-full sm:w-52">
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {shops.data && shops.data.length > 1 && !active && !category && (
          <section aria-labelledby="shops" className="mb-6">
            <h2 id="shops" className="text-xl font-bold">
              {t("home.shops", { n: shops.data.length })}
            </h2>
            <p className="text-[13px] text-muted">{t("home.shopsText")}</p>
            <ul className="no-scrollbar -mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6">
              {/* Shops whose channel can be opened come first. */}
              {[...shops.data].sort((a, b) => Number(Boolean(b.channel)) - Number(Boolean(a.channel))).map((shop) => (
                <li key={shop.id} className="flex w-60 shrink-0">
                  <button type="button" onClick={() => go({ name: "shop", id: shop.id })} className="panel flex w-full items-center gap-3 p-3 text-left transition-transform duration-150 active:scale-[0.98]">
                    <ShopMark name={shop.name} />
                    <span className="min-w-0 flex-1">
                      <ShopName shop={shop} className="font-semibold" />
                      {shop.channel && <Channel name={shop.channel} />}
                      <span className="block text-[13px] text-muted">{t("shop.count", { n: shop.productCount })}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="listings">
          <div className="flex items-center justify-between gap-3">
            <h2 id="listings" className="text-xl font-bold">
              {t("home.listings")}
            </h2>
            <button type="button" onClick={() => setFiltering(true)} className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold shadow-card transition duration-150 active:scale-[0.97]">
              <SlidersHorizontal size={16} /> {t("home.filters")}
              {active > 0 && <span className="grid size-5 place-items-center rounded-full bg-forest text-xs text-surface">{active}</span>}
            </button>
          </div>
          {categories.length > 1 && (
            <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
              {["", ...categories].map((item) => (
                <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className="chip max-w-44 truncate">
                  {item || t("s.enq.all")}
                </button>
              ))}
            </div>
          )}

          {products.loading && <CardSkeletons label={t("home.loading")} />}
          {products.error && (
            <div className="mt-4">
              <ErrorNote message={products.error} onRetry={products.reload} />
            </div>
          )}
          {products.data && visible.length === 0 && (
            <Empty
              icon={PackageSearch}
              title={products.data.length ? t("home.noMatch") : t("home.none")}
              text={products.data.length ? t("home.noMatchText") : t("home.noneText")}
            >
              {products.data.length > 0 && (
                <button type="button" onClick={clear} className="btn-secondary">
                  {t("home.clear")}
                </button>
              )}
            </Empty>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
            {visible.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
            {range && !active && !category && (
              <button type="button" onClick={() => go({ name: "product", id: range.productId })} className="panel col-span-full p-4 text-left transition-transform duration-150 active:scale-[0.98]">
                <span className="flex items-center justify-between gap-2 text-sm font-semibold text-gold">
                  {t("home.samePrices")} {range.isSample && <SampleTag />}
                </span>
                <span className="mt-1 flex items-center justify-between gap-2 text-lg leading-snug font-bold">
                  {range.name} <ChevronRight size={20} className="shrink-0 text-muted" />
                </span>
                <span className="mb-3 block text-sm text-muted">{t("home.rangeCount", { count: range.count, shops: range.shopCount })}</span>
                <PriceRangeBar lowest={range.lowest} highest={range.highest} prices={[range.lowest, range.highest]} />
              </button>
            )}
            {visible.slice(4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
        <footer className="py-8 text-center text-[13px] text-muted">{t("home.footer")}</footer>
      </main>

      {filtering && (
        <Sheet title={t("home.filters")} onClose={() => setFiltering(false)}>
          <div className="relative mt-4">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
            <input type="search" aria-label={t("home.search")} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("home.search")} className="field pl-10" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {FILTERS.map(({ label }) => (
              <button key={label} type="button" aria-pressed={filters.includes(label)} onClick={() => toggle(label)} className="chip">
                {t(label)}
              </button>
            ))}
          </div>
          {shops.data && shops.data.length > 0 && (
            <>
              <h3 className="mt-5 font-semibold">{t("compare.seller")}</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {shops.data.map((item) => (
                  <button key={item.id} type="button" aria-pressed={shopId === item.id} onClick={() => setShopId(shopId === item.id ? "" : item.id)} className="chip max-w-full truncate">
                    {item.name}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="mt-6 flex gap-2">
            <button type="button" onClick={clear} className="btn-secondary px-3">
              {t("home.clear")}
            </button>
            <button type="button" onClick={(event) => event.currentTarget.closest("dialog")?.close()} className="btn-primary flex-1 px-3">
              {t("home.show", { n: visible.length })}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
