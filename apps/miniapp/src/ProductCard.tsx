import type { Product } from "./products";

export default function ProductCard({ product }: { product: Product }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {product.imageUrl ? (
        <div className="relative">
          <img
            src={product.imageUrl}
            alt={product.isSample ? `Illustrative image for ${product.name}` : product.name}
            className="h-40 w-full object-cover"
          />
          {product.isSample && (
            <span className="absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 text-xs font-medium text-slate-700">
              Illustrative image
            </span>
          )}
        </div>
      ) : (
        <div className="flex h-32 items-center justify-center bg-violet-50 text-sm text-violet-700" role="img" aria-label="No product image">
          No image available
        </div>
      )}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-semibold">{product.name}</h2>
          {product.isSample && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">Sample data</span>}
        </div>
        <p className="mt-2 text-lg font-bold text-violet-800">{product.priceEtb.toLocaleString()} ETB</p>
        <p className="mt-1 text-sm text-slate-600">{product.condition} · {product.shop.name}</p>
      </div>
    </article>
  );
}
