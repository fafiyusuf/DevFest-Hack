import { ArrowLeft, ChevronRight, ExternalLink, MapPin, MessageCircle, Pencil, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { channelOf, conditionLabel, etb, isIllustrative, shortDate, specLabel, specEntries, specValue, timeAgo } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import { api, isPreview, merchant, type Explanation, type Product } from "../api";
import PriceRangeBar from "../components/PriceRangeBar";
import ProductCard, { CompareToggle } from "../components/ProductCard";
import RemoveProduct from "../components/RemoveProduct";
import RequestSheet from "../components/RequestSheet";
import { Availability, Channel, ChannelTag, ErrorNote, Loading, MarketNote, More, ProductImage, SampleTag, ShopMark, ShopName, TelegramOnly, TopBar } from "../components/ui";
import { useShared } from "../nav";
import { bindMainButton, hasMainButton, openPost } from "../telegram";
import { useLoad } from "../../../shared/useLoad";

function Explain({ productId }: { productId: string }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; result?: Explanation }>({});
  const run = async () => {
    setState({ busy: true });
    try {
      setState({ result: await api.explain(productId) });
    } catch (cause) {
      setState({ error: cause instanceof Error ? cause.message : t("error.generic") });
    }
  };
  if (state.result) {
    return (
      <div className="space-y-2 animate-rise rounded-card bg-forest-tint p-4 text-[15px]">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-forest">
          <Sparkles size={16} /> {t("product.explanation")}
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
      <button type="button" onClick={run} disabled={state.busy} className="btn w-full bg-forest-tint text-forest">
        <Sparkles size={18} className={state.busy ? "animate-pulse" : ""} /> {t(state.busy ? "product.explaining" : "product.explain")}
      </button>
      {state.error && <ErrorNote message={state.error} />}
    </div>
  );
}

function Prices({ product }: { product: Product }) {
  const { data } = useLoad(() => api.insights(product.id), `insights-${product.id}`);
  const { go } = useShared();
  if (!data) return null;
  const difference = data.stats ? Math.round((product.priceEtb / data.stats.median - 1) * 100) : 0;
  return (
    <section className="panel p-4">
      <h2 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold">
        {t("price.title")}
        {data.confidence === "limited" && <span className="rounded-full bg-gold-tint px-2 py-0.5 text-xs font-semibold text-gold">{t("price.limited")}</span>}
        {data.stats && data.includesSample && <SampleTag />}
      </h2>
      {data.stats ? (
        <>
          <p className={`mt-1 mb-3 text-lg font-bold ${difference > 0 ? "text-gold" : "text-emerald"}`}>{t(difference === 0 ? "price.same" : difference > 0 ? "price.above" : "price.below", { n: Math.abs(difference) })}</p>
          <PriceRangeBar {...data.stats} prices={data.listings.map((listing) => listing.priceEtb)} current={product.priceEtb} />
          <p className="mt-3 text-sm text-muted">
            {t("price.disclaimer")} {data.includesSample && t("price.sampleNote")}
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">{t("price.none", { n: data.minimumListings, shops: data.minimumShops })}</p>
      )}
      {data.listings.length > 0 && (
        <div className="mt-2 border-t border-line">
          <More label={t("price.others")}>
            {data.stats && (
              <p className="text-sm text-muted">
                {t("price.summary", { count: data.count, shops: data.shopCount, median: etb(data.stats.median) })}{" "}
                {t(data.match === "same_condition" ? "price.sameCondition" : "price.anyCondition")}{" "}
                {data.oldest && data.newest && t("price.dates", { from: shortDate(data.oldest), to: shortDate(data.newest) })}
              </p>
            )}
            <ul className="mt-1 divide-y divide-line">
              {data.listings.map((listing) => (
                <li key={listing.id} className="flex min-h-12 items-center gap-3">
                  <button type="button" onClick={() => go({ name: "product", id: listing.id })} className="flex min-h-12 flex-1 items-center justify-between gap-3 text-left">
                    <span>
                      {listing.shopName} <span className="text-[13px] text-muted">{conditionLabel(listing.condition)}, {shortDate(listing.confirmedAt)}</span>
                      {listing.channel && <Channel name={listing.channel} />}
                    </span>
                    <span className="shrink-0 font-semibold whitespace-nowrap">{etb(listing.priceEtb)}</span>
                  </button>
                  {listing.sourceUrl?.startsWith("https://") && (
                    <a href={listing.sourceUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-forest underline underline-offset-2">
                      {t("price.source")}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </More>
        </div>
      )}
    </section>
  );
}

/** Whose item this is. Gebeya is many shops, so the seller and their channel come before everything else about the item. */
function SellerBox({ product }: { product: Product }) {
  const { go } = useShared();
  const { shop, sourceUrl } = product;
  const link = channelOf(sourceUrl) ? sourceUrl! : shop.channel && `https://t.me/${shop.channel.slice(1)}`;
  return (
    <section className="panel p-4" aria-label={t("product.soldBy", { shop: shop.name })}>
      <button type="button" onClick={() => go({ name: "shop", id: shop.id })} className="flex min-h-11 w-full items-center gap-3 text-left">
        <ShopMark name={shop.name} />
        <span className="min-w-0 flex-1">
          <ShopName shop={shop} className="text-[15px] font-semibold" />
          {shop.location && (
            <span className="mt-0.5 flex items-start gap-1 text-[13px] text-muted">
              <MapPin size={13} className="mt-0.5 shrink-0" /> {shop.location}
            </span>
          )}
          <span className="block text-[13px] text-muted">{t("shop.seeAll")}</span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-muted" />
      </button>
      {link && (
        <button type="button" onClick={() => openPost(link)} className="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-control bg-[#e8f3f9] px-4 transition duration-150 active:scale-[0.98]">
          <ChannelTag product={product} className="text-sm" /> <ExternalLink size={15} className="shrink-0 text-[#1c6a96]" />
        </button>
      )}
    </section>
  );
}

/** Edit and delete, for the shop that sells this item. The server checks the owner again. */
function OwnerTools({ product }: { product: Product }) {
  const { data } = useLoad(merchant.me, "merchant");
  return data?.shop?.id === product.shop.id ? <OwnerButtons id={product.id} /> : null;
}

function OwnerButtons({ id }: { id: string }) {
  const { go, back } = useShared();
  const { data } = useLoad(merchant.products, "seller-products");
  const [removing, setRemoving] = useState(false);
  const product = data?.find((item) => item.id === id);
  if (!product) return null;
  return (
    <div className="flex gap-2">
      <button type="button" onClick={() => go({ name: "sellProduct", product })} className="btn-secondary flex-1 px-2">
        <Pencil size={18} className="shrink-0" /> {t("s.prod.edit")}
      </button>
      <button type="button" onClick={() => setRemoving(true)} className="btn-secondary flex-1 px-2 text-clay">
        <Trash2 size={18} className="shrink-0" /> {t("s.prod.delete")}
      </button>
      {removing && <RemoveProduct product={product} onClose={() => setRemoving(false)} onRemoved={back} />}
    </div>
  );
}

export default function ProductDetail({ id }: { id: string }) {
  const { canOrder, go, back } = useShared();
  const { data: product, error, loading, reload } = useLoad(() => api.product(id), `product-${id}`);
  const all = useLoad(api.products, "products");
  const [requesting, setRequesting] = useState(false);

  const canRequest = canOrder && Boolean(product) && product?.available !== false;
  const requestLabel = t(product?.available === false ? "stock.no" : "product.request");
  // Inside Telegram the request uses Telegram's own main button. The open sheet has its own.
  useEffect(() => {
    if (product && !requesting) return bindMainButton(requestLabel, canRequest, () => canRequest && setRequesting(true));
  }, [product, requesting, requestLabel, canRequest]);

  if (!product) {
    return (
      <>
        <TopBar title={t("product.title")} />
        {loading && <Loading label={t("product.loading")} />}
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
      <div className="sticky top-0 z-20 mx-auto flex h-0 max-w-5xl justify-between px-3 *:mt-3 md:px-6">
        <button type="button" onClick={back} aria-label={t("common.back")} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface/90 shadow-card transition duration-150 active:scale-90">
          <ArrowLeft size={20} />
        </button>
        <CompareToggle product={product} />
      </div>
      <main className="mx-auto max-w-5xl pb-28 md:px-6 md:pt-16">
        <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:items-start md:gap-8">
          <div className="relative md:sticky md:top-20 md:overflow-hidden md:rounded-card md:shadow-card">
            <ProductImage product={product} className="aspect-square max-h-[52dvh] w-full md:max-h-[70dvh]" />
            {isIllustrative(product.imageUrl) && (
              <span className="absolute bottom-9 left-4 rounded-full bg-surface/90 px-3 py-1 text-[13px] font-medium md:bottom-4">{t("common.illustrative")}</span>
            )}
          </div>
          <div className="relative -mt-6 space-y-5 rounded-t-[28px] bg-ivory px-4 pt-6 md:mt-0 md:rounded-none md:bg-transparent md:px-0 md:pt-0">
          <section>
            <p className="flex items-center justify-between gap-3">
              <span className="text-[28px] leading-none font-bold text-forest">{etb(product.priceEtb)}</span>
              {product.isSample && <SampleTag className="shrink-0" />}
            </p>
            {product.yourPriceEtb && <p className="mt-2 w-fit rounded-full bg-emerald-tint px-3 py-1 text-sm font-semibold text-emerald">{t("thread.yourPrice", { price: etb(product.yourPriceEtb) })}</p>}
            <h1 className="mt-2 text-xl leading-snug font-semibold break-words">{product.name}</h1>
            <MarketNote product={product} className="mt-1" />
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
              <Availability available={product.available} />
              <span>{conditionLabel(product.condition)}</span>
              {product.confirmedAt && <span>{t("product.confirmed", { when: timeAgo(product.confirmedAt) })}</span>}
            </p>
            {product.available === null && <p className="mt-2 text-sm text-muted">{t("product.askFirst")}</p>}
          </section>

          {canOrder && !isPreview && <OwnerTools product={product} />}

          <SellerBox product={product} />

          {!isPreview && <Explain key={`explain-${product.id}`} productId={product.id} />}

          <section>
            <h2 className="text-[17px] font-semibold">{t("product.specs")}</h2>
            {specs.length ? (
              <dl className="mt-2 grid grid-cols-2 gap-2">
                {specs.map(([key, value]) => (
                  <div key={key} className="min-w-0 rounded-control bg-surface px-3.5 py-3 last:odd:col-span-2">
                    <dt className="text-[13px] text-muted">{specLabel(key)}</dt>
                    <dd className="font-semibold break-words">{specValue(key, value)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-1 text-sm text-muted">{t("product.noSpecs")}</p>
            )}
            {product.description && <p className="mt-3 leading-relaxed break-words whitespace-pre-wrap">{product.description}</p>}
          </section>

          <Prices key={`prices-${product.id}`} product={product} />

          {!canOrder && !isPreview && <TelegramOnly />}
          </div>
        </div>

        {similar.length > 0 && (
          <section className="mt-6 px-4 md:mt-10 md:px-0">
            <h2 className="text-[17px] font-semibold">{t("product.alternatives")}</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
              {similar.map((item) => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>
          </section>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-lg gap-2 rounded-t-[22px] bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-float md:bottom-3 md:rounded-[22px]">
        <button type="button" disabled={!canOrder} onClick={() => go({ name: "ask", product })} className="btn-secondary flex-1 px-2">
          <MessageCircle size={18} className="shrink-0" /> {t("product.ask")}
        </button>
        {!hasMainButton && (
          <button type="button" disabled={!canRequest} onClick={() => setRequesting(true)} className="btn-primary flex-1 px-2">
            {requestLabel}
          </button>
        )}
      </div>
      {requesting && <RequestSheet product={product} onClose={() => setRequesting(false)} />}
    </>
  );
}
