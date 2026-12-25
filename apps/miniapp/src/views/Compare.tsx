import { Scale, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { availabilityLabel, conditionLabel, etb, specEntries, specLabel, specValue } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import { api, isPreview, type Comparison, type Product } from "../api";
import { ChannelTag, Empty, ErrorNote, ProductImage, SampleTag, TopBar } from "../components/ui";
import { useShared } from "../nav";

type Row = { label: string; values: string[]; best?: number | null; lowest?: boolean };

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
    { label: t("compare.price"), lowest: true, values: products.map((product) => etb(product.priceEtb)), best: bestIndex(products.map((product) => product.priceEtb), "low") },
    ...keys.map((key) => ({
      label: specLabel(key),
      values: products.map((product) => specValue(key, product.specs[key])),
      best: key.endsWith("Gb") ? bestIndex(products.map((product) => product.specs[key] as number | undefined), "high") : null,
    })),
    { label: t("field.condition"), values: products.map((product) => conditionLabel(product.condition)) },
    { label: t("compare.seller"), values: products.map((product) => product.shop.name) },
    { label: t("compare.availability"), values: products.map((product) => availabilityLabel(product.available)) },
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
      setState({ key, error: cause instanceof Error ? cause.message : t("error.generic") });
    }
  }

  if (compared.length < 2) {
    return (
      <>
        <TopBar title={t("compare.title")} />
        <Empty icon={Scale} title={t(compared.length ? "compare.addOne" : "compare.nothing")} text={t("compare.hint")}>
          <button type="button" className="btn-primary" onClick={() => go({ name: "home" })}>
            {t("compare.browse")}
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
      <TopBar title={t("compare.title")} />
      <main className="mx-auto max-w-4xl px-4 pt-4 pb-8">
        <div className="grid gap-3" style={columns}>
          {compared.map((product) => (
            <div key={product.id} className="relative">
              <button type="button" onClick={() => go({ name: "product", id: product.id })} className="block w-full text-left">
                <ProductImage product={product} className="aspect-square w-full rounded-control" />
                <span className="mt-2 block text-[15px] leading-snug font-semibold">{product.name}</span>
                <ChannelTag product={product} className="mt-0.5" />
              </button>
              {product.isSample && <SampleTag className="mt-1 inline-block" />}
              <button
                type="button"
                onClick={() => toggleCompare(product)}
                aria-label={t("compare.remove", { name: product.name, shop: product.shop.name })}
                className="absolute top-1 right-1 grid size-11 place-items-center rounded-full bg-surface/90 shadow-card"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>

        <dl className="panel mt-4 divide-y divide-line px-4 py-1">
          {rows.map((row) => {
            const same = row.values.every((value) => value === row.values[0]);
            return (
              <div key={row.label} className="py-2.5">
                <dt className="text-[13px] text-muted">
                  {row.label}
                  {same && `, ${t("compare.same")}`}
                </dt>
                {same ? (
                  <dd className="text-muted">{row.values[0]}</dd>
                ) : (
                  <div className="grid gap-3" style={columns}>
                    {row.values.map((value, index) => (
                      <dd key={compared[index].id} className={`text-[15px] ${index === row.best ? "font-bold text-emerald" : "font-medium"}`}>
                        {value}
                        {index === row.best && <span className="block text-[13px] font-medium">{t(row.lowest ? "price.lowest" : "price.highest")}</span>}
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
            <Sparkles size={18} /> {t(ai.busy ? "compare.comparing" : "compare.which")}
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
              <Sparkles size={16} /> {t("compare.ai")}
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
