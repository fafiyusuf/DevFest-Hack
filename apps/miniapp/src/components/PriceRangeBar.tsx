import { etb } from "../../../shared/format";
import { t } from "../../../shared/i18n";

/** Every comparable listing as a mark between the lowest and highest listed price. */
export default function PriceRangeBar({ lowest, highest, prices, current }: { lowest: number; highest: number; prices: number[]; current?: number }) {
  // The product itself is not one of the comparables, so its price can lie outside their range.
  const position = (price: number) => (highest === lowest ? 50 : Math.min(100, Math.max(0, ((price - lowest) / (highest - lowest)) * 100)));
  return (
    <div>
      <div className="relative mx-2 h-6" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded bg-line" />
        {prices.map((price, index) => (
          <span
            key={index}
            style={{ left: `${position(price)}%` }}
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-muted"
          />
        ))}
        {current !== undefined && (
          <span style={{ left: `${position(current)}%` }} className="absolute top-1/2 z-10 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-forest" />
        )}
      </div>
      <div className="flex justify-between text-sm">
        <span>
          <span className="block text-muted">{t("price.lowest")}</span>
          <span className="font-semibold">{etb(lowest)}</span>
        </span>
        <span className="text-right">
          <span className="block text-muted">{t("price.highest")}</span>
          <span className="font-semibold">{etb(highest)}</span>
        </span>
      </div>
    </div>
  );
}
