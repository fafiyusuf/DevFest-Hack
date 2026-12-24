import { useEffect, useState } from "react";
import ProductCard from "./ProductCard";
import { getProducts, type Product } from "./products";

type TelegramWebApp = {
  initData: string;
  ready(): void;
  expand(): void;
};

declare global {
  interface Window {
    Telegram?: { WebApp: TelegramWebApp };
  }
}

export default function App() {
  const [greeting, setGreeting] = useState("Guest (browser mode)");
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    if (!webApp) return;
    webApp.ready();
    webApp.expand();
    if (!webApp.initData) return;

    const controller = new AbortController();
    fetch("/api/auth/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData: webApp.initData }),
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Telegram verification failed");
        return response.json() as Promise<{ first_name: string }>;
      })
      .then((user) => setGreeting(`Hello, ${user.first_name}`))
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== "AbortError") setGreeting("Telegram verification failed");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      getProducts(query, controller.signal)
        .then(setProducts)
        .catch((cause: unknown) => {
          if (cause instanceof Error && cause.name !== "AbortError") setError("Could not load products. Please try again.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, query ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <main className="mx-auto min-h-screen max-w-lg bg-slate-50 px-4 pb-8 text-slate-900">
      <header className="pt-8 pb-5">
        <p className="text-sm font-semibold tracking-widest text-violet-700 uppercase">Gebeya AI</p>
        <h1 className="mt-2 text-2xl font-bold">Find a laptop</h1>
        <p className="mt-1 text-sm text-slate-600">{greeting}</p>
        {new URLSearchParams(window.location.search).has("demo") && <p className="mt-2 text-sm font-medium text-amber-800">Offline sample preview</p>}
      </header>

      <label htmlFor="search" className="block text-sm font-medium">Search listings</label>
      <input
        id="search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by name"
        className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 outline-none focus:border-violet-600"
      />

      <section className="mt-6 space-y-3" aria-live="polite">
        {loading && <p className="text-slate-600">Loading products…</p>}
        {!loading && error && <p className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
        {!loading && !error && products.length === 0 && <p className="text-slate-600">No products found.</p>}
        {!loading && !error && products.map((product) => <ProductCard key={product.id} product={product} />)}
      </section>
      <footer className="pt-8 text-center text-xs text-slate-500">Built by Divas</footer>
    </main>
  );
}
