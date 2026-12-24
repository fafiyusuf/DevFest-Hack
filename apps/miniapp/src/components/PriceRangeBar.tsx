import { etb } from "../../../shared/format";

/** Every comparable listing as a mark between the lowest and highest listed price. */
export default function PriceRangeBar({ lowest, highest, prices, current }: { lowest: number; highest: number; prices: number[]; current?: number }) {
  const position = (price: number) => (highest === lowest ? 50 : ((price - lowest) / (highest - lowest)) * 100);
  return (
    <div>
      <div className="relative mx-2 h-6" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded bg-line" />
        {prices.map((price, index) => (
          <span
            key={index}
            style={{ left: `${position(price)}%` }}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface ${
              price === current ? "z-10 size-4 bg-forest" : "size-3 bg-muted"
            }`}
          />
        ))}
      </div>
      <div className="flex justify-between text-sm">
        <span>
          <span className="block text-muted">Lowest</span>
          <span className="font-semibold">{etb(lowest)}</span>
        </span>
        <span className="text-right">
          <span className="block text-muted">Highest</span>
          <span className="font-semibold">{etb(highest)}</span>
        </span>
      </div>
    </div>
  );
}
