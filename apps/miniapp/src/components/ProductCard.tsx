import { Check, Scale } from "lucide-react";
import { conditionLabel, etb, shortSpecs } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import type { Product } from "../api";
import { useShared } from "../nav";
import { Availability, ChannelTag, MarketNote, ProductImage, SampleTag, ShopName } from "./ui";

export function CompareToggle({ product }: { product: Product }) {
  const { compared, toggleCompare } = useShared();
  const selected = compared.some((item) => item.id === product.id);
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t(selected ? "compare.remove" : "compare.add", { name: product.name, shop: product.shop.name })}
      onClick={() => toggleCompare(product)}
      className={`grid size-11 shrink-0 place-items-center rounded-full shadow-card transition duration-150 active:scale-90 ${selected ? "bg-saffron text-ink" : "bg-surface/90 text-ink"}`}
    >
      {selected ? <Check size={18} strokeWidth={2.5} /> : <Scale size={18} />}
    </button>
  );
}

/** Only what helps to choose: price, seller, and how the price compares. The last check is on the product's own screen. */
export default function ProductCard({ product }: { product: Product }) {
  const { go } = useShared();
  return (
    <article className="panel relative flex min-w-0 flex-col overflow-hidden transition-transform duration-150 has-[>button:active]:scale-[0.98]">
      <button type="button" onClick={() => go({ name: "product", id: product.id })} className="flex flex-1 flex-col text-left">
        <ProductImage product={product} className="aspect-square w-full" />
        <span className="flex w-full flex-1 flex-col p-3">
          <span className="text-[17px] font-bold text-forest">{etb(product.priceEtb)}</span>
          <span className="line-clamp-2 leading-snug font-semibold">{product.name}</span>
          <span className="mt-0.5 truncate text-[13px] text-muted">{[conditionLabel(product.condition), shortSpecs(product.specs)].filter(Boolean).join(" · ")}</span>
          <ShopName shop={product.shop} className="mt-1" />
          <MarketNote product={product} className="mt-0.5" />
          <span className="mt-auto pt-2">
            <ChannelTag sourceUrl={product.sourceUrl} className="mb-0.5" />
            <Availability available={product.available} />
          </span>
        </span>
      </button>
      {product.isSample && <SampleTag className="pointer-events-none absolute top-3 left-2 max-w-[calc(100%-4rem)] leading-tight" />}
      <div className="absolute top-2 right-2">
        <CompareToggle product={product} />
      </div>
    </article>
  );
}
