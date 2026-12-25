import { ExternalLink, MapPin, PackageSearch } from "lucide-react";
import { t } from "../../../shared/i18n";
import { useLoad } from "../../../shared/useLoad";
import { api } from "../api";
import ProductCard from "../components/ProductCard";
import { CardSkeletons, Channel, Empty, ErrorNote, SampleTag, ShopMark, ShopName, TopBar } from "../components/ui";
import { openPost } from "../telegram";

/** One seller of the marketplace: who they are, their channel, and everything they list. */
export default function ShopPage({ id }: { id: string }) {
  const products = useLoad(() => api.shopProducts(id), `shop-${id}`);
  const shops = useLoad(api.shops, "shops");
  const about = shops.data?.find((item) => item.id === id);
  const shop = about ?? products.data?.[0]?.shop;
  return (
    <>
      <TopBar title={shop?.name ?? t("compare.seller")} />
      <main className="mx-auto max-w-6xl px-4 pt-2 pb-10 sm:px-6">
        {shop && (
          <section className="panel p-4">
            <div className="flex items-center gap-3">
              <ShopMark name={shop.name} />
              <div className="min-w-0 flex-1">
                <ShopName shop={shop} className="text-[17px] font-semibold" />
                {shop.location && (
                  <p className="mt-0.5 flex items-start gap-1 text-[13px] text-muted">
                    <MapPin size={13} className="mt-0.5 shrink-0" /> {shop.location}
                  </p>
                )}
              </div>
              {about?.isSample && <SampleTag className="shrink-0" />}
            </div>
            {about?.description && <p className="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">{about.description}</p>}
            {shop.channel && (
              <button type="button" onClick={() => openPost(`https://t.me/${shop.channel!.slice(1)}`)} className="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-control bg-[#e8f3f9] px-4 transition duration-150 active:scale-[0.98]">
                <Channel name={shop.channel} className="text-sm" /> <ExternalLink size={15} className="shrink-0 text-[#1c6a96]" />
              </button>
            )}
          </section>
        )}
        {products.loading && <CardSkeletons label={t("home.loading")} />}
        {products.error && (
          <div className="mt-4">
            <ErrorNote message={products.error} onRetry={products.reload} />
          </div>
        )}
        {products.data?.length === 0 && <Empty icon={PackageSearch} title={t("home.none")} text={t("shop.none")} />}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
          {products.data?.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </main>
    </>
  );
}
