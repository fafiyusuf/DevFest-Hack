import { ArrowRight, Search, Sparkles } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { etb, plural } from "../../../shared/format";
import { api, isPreview, type Product } from "../api";
import ProductCard from "../components/ProductCard";
import { Empty, ErrorNote, Loading, SampleTag } from "../components/ui";
import { useShared } from "../nav";
import { displayName } from "../telegram";
import { useLoad } from "../../../shared/useLoad";

const EXAMPLES = ["A laptop for programming under 50,000 ETB", "Something light for a student", "16 GB RAM, but as cheap as possible"];

const FILTERS: { label: string; test: (product: Product) => boolean }[] = [
  { label: "In stock", test: (product) => product.available === true },
  { label: "Under 40,000 ETB", test: (product) => product.priceEtb < 40000 },
  { label: "16 GB RAM or more", test: (product) => Number(product.specs.ramGb) >= 16 },
  { label: "New", test: (product) => product.condition === "new" },
];

const chip = (active: boolean) =>
  `min-h-10 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors ${
    active ? "border-forest bg-forest text-surface" : "border-line bg-surface"
  }`;

export default function Home() {
  const { go, sendToAssistant } = useShared();
  const [need, setNeed] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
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
      const text = [product.name, product.category, product.brand, product.shop.name].join(" ").toLowerCase();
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
  const toggle = (label: string) => setFilters((current) => (current.includes(label) ? current.filter((item) => item !== label) : [...current, label]));
  const range = ranges.data?.[0];
  const shop = shops.data?.find((item) => item.id === shopId);

  return (
    <>
      <header className="bg-forest-deep text-ivory">
        <div className="px-4 pt-5 pb-6">
          <p className="flex items-baseline gap-2 text-[17px] font-bold">
            Gebeya AI <span className="text-sm font-medium opacity-80" lang="am">ገበያ</span>
          </p>
          <h1 className="mt-5 text-[26px] leading-tight font-semibold text-balance">
            {displayName ? `${displayName}, what are you looking for?` : "What are you looking for?"}
          </h1>
          <p className="mt-1.5 text-[15px] opacity-85">Say it in your own words. We compare listings from every shop.</p>
          <form onSubmit={submit} className="mt-4 flex gap-2 rounded-card bg-surface p-1.5">
            <label htmlFor="need" className="sr-only">
              Describe what you need
            </label>
            <input
              id="need"
              value={need}
              onChange={(event) => setNeed(event.target.value)}
              maxLength={1000}
              enterKeyHint="send"
              placeholder="Tell us what you're looking for…"
              className="min-w-0 flex-1 bg-transparent px-2.5 text-base text-ink outline-none placeholder:text-muted"
            />
            <button type="submit" disabled={!need.trim()} aria-label="Ask the assistant" className="btn-primary px-3.5">
              <Sparkles size={18} /> Ask
            </button>
          </form>
        </div>
        <div className="tibeb" />
      </header>

      <main className="px-4 pt-4">
        {isPreview && <p className="mb-4 rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">Offline sample preview. AI, messages and requests are off.</p>}

        {!isPreview && (
          <ul className="space-y-1" aria-label="Example questions">
            {EXAMPLES.map((example) => (
              <li key={example}>
                <button type="button" onClick={() => ask(example)} className="flex min-h-10 w-full items-center gap-2 text-left text-[15px] text-forest">
                  <ArrowRight size={16} className="shrink-0" /> {example}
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
              Same model, different prices {range.isSample && <SampleTag />}
            </span>
            <span className="mt-1 block leading-snug">
              <span className="font-semibold">{range.name}</span> is listed {range.count} times in {plural(range.shopCount, "shop")}, from{" "}
              <span className="font-semibold text-forest">{etb(range.lowest)}</span> to {etb(range.highest)}.
            </span>
          </button>
        )}

        <section className="mt-6" aria-labelledby="listings">
          <div className="flex items-baseline justify-between">
            <h2 id="listings" className="text-lg font-semibold">
              Listings
            </h2>
            {products.data && <span className="text-sm text-muted">{visible.length} of {products.data.length}</span>}
          </div>
          <div className="relative mt-2">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input
              type="search"
              aria-label="Search listings by name, brand or shop"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, brand or shop"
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
                {label}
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

          {products.loading && <Loading label="Loading listings" />}
          {products.error && (
            <div className="mt-4">
              <ErrorNote message={products.error} onRetry={products.reload} />
            </div>
          )}
          {products.data && visible.length === 0 && (
            <Empty
              title={products.data.length ? "No listing matches" : "No listings yet"}
              text={products.data.length ? "Try fewer filters, or describe what you need to the assistant." : "Shops have not added products yet."}
            />
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {visible.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
        <footer className="py-8 text-center text-[13px] text-muted">Shop smarter. Discover more. Built by Divas.</footer>
      </main>
    </>
  );
}
