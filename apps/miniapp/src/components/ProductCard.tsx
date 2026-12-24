import { Check, Scale } from "lucide-react";
import { conditionLabel, etb, shortSpecs, timeAgo } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import type { Product } from "../api";
import { useShared } from "../nav";
import { Availability, ProductImage, SampleTag } from "./ui";

export function CompareToggle({ product }: { product: Product }) {
  const { compared, toggleCompare } = useShared();
  const selected = compared.some((item) => item.id === product.id);
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t(selected ? "compare.remove" : "compare.add", { name: product.name, shop: product.shop.name })}
      onClick={() => toggleCompare(product)}
      className={`grid size-11 place-items-center rounded-control border transition-colors ${
        selected ? "border-forest bg-forest text-surface" : "border-line bg-surface text-ink"
      }`}
    >
      {selected ? <Check size={18} /> : <Scale size={18} />}
    </button>
  );
}

export default function ProductCard({ product }: { product: Product }) {
  const { go } = useShared();
  return (
    <article className="panel relative flex flex-col overflow-hidden">
      <button type="button" onClick={() => go({ name: "product", id: product.id })} className="flex flex-1 flex-col text-left">
        <ProductImage product={product} className="aspect-[4/3] w-full" />
        {product.isSample && <SampleTag className="absolute top-2 left-2 max-w-[calc(100%-4.5rem)] leading-tight" />}
        <span className="flex flex-1 flex-col p-3">
          <span className="line-clamp-2 leading-snug font-semibold">{product.name}</span>
          <span className="mt-0.5 text-[13px] text-muted">{shortSpecs(product.specs) || t("common.specsNotListed")}</span>
          <span className="mt-auto pt-2 text-[17px] font-bold text-forest">{etb(product.priceEtb)}</span>
          <span className="truncate text-[13px] text-muted">
            {conditionLabel(product.condition)}, {product.shop.name}
          </span>
          <Availability available={product.available} />
          {product.confirmedAt && <span className="text-xs text-muted">{t("product.confirmed", { when: timeAgo(product.confirmedAt) })}</span>}
        </span>
      </button>
      <div className="absolute top-2 right-2">
        <CompareToggle product={product} />
      </div>
    </article>
  );
}
