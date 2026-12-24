import { Sparkles, X } from "lucide-react";
import { useState } from "react";
import { availabilityLabel, capitalize, etb, specEntries, specLabel, specValue } from "../../../shared/format";
import { api, isPreview, type Comparison, type Product } from "../api";
import { Empty, ErrorNote, ProductImage, SampleTag, TopBar } from "../components/ui";
import { useShared } from "../nav";

type Row = { label: string; values: string[]; best?: number | null };

/** Index of the single best number, or null when values are missing or tied. */
function bestIndex(values: (number | undefined)[], prefer: "low" | "high") {
  if (values.some((value) => typeof value !== "number")) return null;
  const numbers = values as number[];
  const target = prefer === "low" ? Math.min(...numbers) : Math.max(...numbers);
  return numbers.filter((value) => value === target).length === 1 ? numbers.indexOf(target) : null;
}

function rowsFor(products: Product[]): Row[] {
  const keys = [...new Set(["cpu", "ramGb", "storageGb", ...products.flatMap((product) => specEntries(product.specs).map(([key]) => key))])];
  return [
    { label: "Price", values: products.map((product) => etb(product.priceEtb)), best: bestIndex(products.map((product) => product.priceEtb), "low") },
    ...keys.map((key) => ({
      label: specLabel(key),
      values: products.map((product) => specValue(key, product.specs[key])),
      best: key.endsWith("Gb") ? bestIndex(products.map((product) => product.specs[key] as number | undefined), "high") : null,
    })),
    { label: "Condition", values: products.map((product) => capitalize(product.condition)) },
    { label: "Seller", values: products.map((product) => product.shop.name) },
    { label: "Availability", values: products.map((product) => availabilityLabel(product.available)) },
  ];
}

export default function Compare() {
  const { compared, toggleCompare, go, chat } = useShared();
  const [state, setState] = useState<{ key?: string; busy?: boolean; error?: string; result?: Comparison }>({});
  const key = compared.map((product) => product.id).join();
  const ai = state.key === key ? state : {};
  const lastNeed = chat.findLast((entry) => entry.role === "shopper")?.text ?? null;

  async function askAi() {
    setState({ key, busy: true });
    try {
      setState({ key, result: await api.compare(compared.map((product) => product.id), lastNeed?.slice(0, 500) ?? null) });
    } catch (cause) {
      setState({ key, error: cause instanceof Error ? cause.message : "Could not compare these products" });
    }
  }

  if (compared.length < 2) {
    return (
      <>
        <TopBar title="Compare" />
        <Empty title={compared.length ? "Add one more product" : "Nothing to compare yet"} text="Tap the scales on two or three listings to see them side by side.">
          <button type="button" className="btn-primary" onClick={() => go({ name: "home" })}>
            Browse listings
          </button>
        </Empty>
      </>
    );
  }

  const rows = rowsFor(compared);
  const columns = { gridTemplateColumns: `repeat(${compared.length}, minmax(0, 1fr))` };
  const summary = ai.result;
  return (
    <>
      <TopBar title="Compare" />
      <main className="px-4 pt-4 pb-8">
        <div className="grid gap-3" style={columns}>
          {compared.map((product) => (
            <div key={product.id} className="relative">
              <button type="button" onClick={() => go({ name: "product", id: product.id })} className="block w-full text-left">
                <ProductImage product={product} className="aspect-square w-full rounded-control" />
                <span className="mt-2 block text-[15px] leading-snug font-semibold">{product.name}</span>
              </button>
              {product.isSample && <SampleTag className="mt-1 inline-block" />}
              <button
                type="button"
                onClick={() => toggleCompare(product)}
                aria-label={`Remove ${product.name} from ${product.shop.name}`}
                className="absolute top-1 right-1 grid size-9 place-items-center rounded-control bg-surface"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>

        <dl className="mt-4 divide-y divide-line border-y border-line">
          {rows.map((row) => {
            const same = row.values.every((value) => value === row.values[0]);
            return (
              <div key={row.label} className="py-2.5">
                <dt className="text-[13px] text-muted">
                  {row.label}
                  {same && ", same for all"}
                </dt>
                {same ? (
                  <dd className="text-muted">{row.values[0]}</dd>
                ) : (
                  <div className="grid gap-3" style={columns}>
                    {row.values.map((value, index) => (
                      <dd key={compared[index].id} className={`text-[15px] ${index === row.best ? "font-bold text-emerald" : "font-medium"}`}>
                        {value}
                        {index === row.best && <span className="block text-[13px] font-medium">{row.label === "Price" ? "Lowest" : "Highest"}</span>}
                      </dd>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </dl>

        {!isPreview && !summary && (
          <button type="button" onClick={askAi} disabled={ai.busy} className="btn-primary mt-5 w-full">
            <Sparkles size={18} /> {ai.busy ? "Comparing…" : "Which one suits me?"}
          </button>
        )}
        {ai.error && (
          <div className="mt-3">
            <ErrorNote message={ai.error} />
          </div>
        )}
        {summary && (
          <section className="mt-5 rounded-card bg-forest-tint p-3.5 text-[15px]" aria-live="polite">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-forest">
              <Sparkles size={16} /> AI comparison
            </h2>
            <p className="mt-2 leading-relaxed">{summary.summary}</p>
            <ul className="mt-2 space-y-2">
              {summary.bestFor.map((item) => {
                const product = compared.find((entry) => entry.id === item.productId);
                return (
                  product && (
                    <li key={item.productId}>
                      <span className="font-semibold">
                        {product.name}, {product.shop.name}:
                      </span>{" "}
                      {item.text}
                    </li>
                  )
                );
              })}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
