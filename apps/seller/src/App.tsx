import { useEffect, useState } from "react";
import { getProducts, type Product } from "./products";

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getProducts(controller.signal)
      .then(setProducts)
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== "AbortError") setError("Could not load products. Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-slate-900">
      <header className="mb-6">
        <p className="text-sm font-semibold tracking-widest text-violet-700 uppercase">Divas</p>
        <h1 className="mt-2 text-3xl font-bold">Seller dashboard</h1>
        <p className="mt-1 text-slate-600">Product listings · Read only</p>
        {new URLSearchParams(window.location.search).has("demo") && <p className="mt-2 text-sm font-medium text-amber-800">Offline sample preview</p>}
      </header>

      {loading && <p>Loading products…</p>}
      {!loading && error && <p className="rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}
      {!loading && !error && products.length === 0 && <p>No products found.</p>}
      {!loading && !error && products.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Shop</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {products.map((product) => (
                <tr key={product.id}>
                  <td className="px-4 py-3 font-medium">
                    {product.name}
                    {product.isSample && <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-900">Sample data</span>}
                  </td>
                  <td className="px-4 py-3">{product.shop.name}</td>
                  <td className="px-4 py-3">{product.priceEtb.toLocaleString()} ETB</td>
                  <td className="px-4 py-3 capitalize">{product.condition}</td>
                  <td className="px-4 py-3">{product.available === null ? "Unknown" : product.available ? "Available" : "Unavailable"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
