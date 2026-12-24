import { MapPin, MessageCircle, Sparkles } from "lucide-react";
import { useState } from "react";
import { capitalize, etb, isIllustrative, specEntries, specLabel, specValue } from "../../../shared/format";
import { api, isPreview, type Explanation, type Product } from "../api";
import PriceRangeBar from "../components/PriceRangeBar";
import ProductCard, { CompareToggle } from "../components/ProductCard";
import RequestSheet from "../components/RequestSheet";
import { Availability, ErrorNote, Loading, ProductImage, SampleTag, TelegramOnly, TopBar } from "../components/ui";
import { useShared } from "../nav";
import { useLoad } from "../../../shared/useLoad";

function Explain({ productId }: { productId: string }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; result?: Explanation }>({});
  const run = async () => {
    setState({ busy: true });
    try {
      setState({ result: await api.explain(productId) });
    } catch (cause) {
      setState({ error: cause instanceof Error ? cause.message : "Could not explain this product" });
    }
  };
  if (state.result) {
    return (
      <div className="space-y-2 rounded-card bg-forest-tint p-3.5 text-[15px]">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-forest">
          <Sparkles size={16} /> AI explanation
        </p>
        <p className="leading-relaxed">{state.result.summary}</p>
        <dl className="space-y-1.5">
          {state.result.specs.map((item) => (
            <div key={item.label}>
              <dt className="inline font-semibold">{item.label}: </dt>
              <dd className="inline">{item.meaning}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <button type="button" onClick={run} disabled={state.busy} className="btn-secondary w-full">
        <Sparkles size={18} /> {state.busy ? "Reading the listing…" : "Explain this in simple words"}
      </button>
      {state.error && <ErrorNote message={state.error} />}
    </div>
  );
}

function Prices({ product }: { product: Product }) {
  const { data } = useLoad(() => api.insights(product.id), `insights-${product.id}`);
  const { go } = useShared();
  if (!data) return null;
  const others = data.listings.filter((listing) => listing.id !== product.id);
  if (!data.stats && !others.length) return null;
  return (
    <section>
      <h2 className="text-[17px] font-semibold">Prices for this model</h2>
      {data.stats ? (
        <div className="mt-3">
          <PriceRangeBar {...data.stats} prices={data.listings.map((listing) => listing.priceEtb)} current={product.priceEtb} />
          <p className="mt-3 text-sm text-muted">
            {data.count} listings in {data.shopCount} {data.shopCount === 1 ? "shop" : "shops"} with the same memory and storage. The middle price is {etb(data.stats.median)}.
            These are prices shops listed here, not a market valuation, and condition can differ.
          </p>
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted">Fewer than {data.minimumListings} comparable listings, so there is no price range yet.</p>
      )}
      {others.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {others.map((listing) => (
            <li key={listing.id}>
              <button type="button" onClick={() => go({ name: "product", id: listing.id })} className="flex min-h-12 w-full items-center justify-between gap-3 text-left">
                <span>
                  {listing.shopName} <span className="text-muted">({listing.condition})</span>
                </span>
                <span className="font-semibold">{etb(listing.priceEtb)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function ProductDetail({ id }: { id: string }) {
  const { canOrder, go } = useShared();
  const { data: product, error, loading, reload } = useLoad(() => api.product(id), `product-${id}`);
  const all = useLoad(api.products, "products");
  const [requesting, setRequesting] = useState(false);

  if (!product) {
    return (
      <>
        <TopBar title="Product" />
        {loading && <Loading label="Loading product" />}
        {error && (
          <div className="p-4">
            <ErrorNote message={error} onRetry={reload} />
          </div>
        )}
      </>
    );
  }

  const similar = (all.data ?? [])
    .filter((item) => item.id !== product.id && item.category === product.category && item.model !== product.model && item.available !== false)
    .sort((a, b) => Math.abs(a.priceEtb - product.priceEtb) - Math.abs(b.priceEtb - product.priceEtb))
    .slice(0, 4);
  const specs = specEntries(product.specs);

  return (
    <>
      <TopBar title={product.name}>
        <CompareToggle product={product} />
      </TopBar>
      <main className="pb-24">
        <div className="relative">
          <ProductImage product={product} className="aspect-[4/3] w-full" />
          {isIllustrative(product.imageUrl) && (
            <span className="absolute bottom-3 left-3 rounded bg-surface px-2 py-1 text-[13px] font-medium">Illustrative image, not this exact product</span>
          )}
        </div>
        <div className="space-y-6 px-4 pt-4">
          <section>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl leading-snug font-semibold">{product.name}</h2>
              {product.isSample && <SampleTag className="mt-1 shrink-0" />}
            </div>
            <p className="mt-1 text-2xl font-bold text-forest">{etb(product.priceEtb)}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3">
              <Availability available={product.available} />
              <span className="text-[13px] text-muted">{capitalize(product.condition)}</span>
            </p>
            {product.available === null && <p className="mt-1 text-sm text-muted">Ask the shop before you travel or make plans.</p>}
          </section>

          <section>
            <h2 className="text-[17px] font-semibold">Specifications</h2>
            {specs.length ? (
              <dl className="mt-1 divide-y divide-line">
                {specs.map(([key, value]) => (
                  <div key={key} className="flex justify-between gap-4 py-2.5">
                    <dt className="text-muted">{specLabel(key)}</dt>
                    <dd className="text-right font-medium">{specValue(key, value)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-1 text-sm text-muted">The shop has not listed any.</p>
            )}
            {product.description && <p className="mt-2 leading-relaxed whitespace-pre-wrap">{product.description}</p>}
            {!isPreview && (
              <div className="mt-3">
                <Explain key={product.id} productId={product.id} />
              </div>
            )}
          </section>

          <Prices key={product.id} product={product} />

          <section>
            <h2 className="text-[17px] font-semibold">Sold by {product.shop.name}</h2>
            {product.shop.location && (
              <p className="mt-1 flex items-start gap-1.5 text-muted">
                <MapPin size={16} className="mt-1 shrink-0" /> {product.shop.location}
              </p>
            )}
          </section>

          {!canOrder && !isPreview && <TelegramOnly />}

          {similar.length > 0 && (
            <section>
              <h2 className="text-[17px] font-semibold">Alternatives near this price</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {similar.map((item) => (
                  <ProductCard key={item.id} product={item} />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-lg gap-2 border-t border-line bg-ivory p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button type="button" disabled={!canOrder} onClick={() => go({ name: "ask", product })} className="btn-secondary flex-1">
          <MessageCircle size={18} /> Ask the shop
        </button>
        <button type="button" disabled={!canOrder || product.available === false} onClick={() => setRequesting(true)} className="btn-primary flex-1">
          {product.available === false ? "Unavailable" : "Request product"}
        </button>
      </div>
      {requesting && <RequestSheet product={product} onClose={() => setRequesting(false)} />}
    </>
  );
}
