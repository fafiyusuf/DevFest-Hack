import { ArrowUp, ArrowUpRight, Plus, Scale, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { conditionLabel, etb, shortSpecs, timeAgo } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import { useLoad } from "../../../shared/useLoad";
import { api, type Recommendation } from "../api";
import { CompareToggle } from "../components/ProductCard";
import { Availability, ChannelTag, ErrorNote, ProductImage, SampleTag, MarketNote, ShopName } from "../components/ui";
import { MAX_COMPARED, useShared } from "../nav";
import { refresh } from "../searches";

const EXAMPLES: TextKey[] = ["home.example1", "home.example2", "home.example3"];

/** The best match gets the large picture. The rest stay short, so they are easy to scan. */
function Pick({ item, best }: { item: Recommendation; best: boolean }) {
  const { go } = useShared();
  const { product } = item;
  return (
    <li className={`panel relative animate-rise overflow-hidden ${best ? "ring-2 ring-saffron" : ""}`}>
      <button type="button" onClick={() => go({ name: "product", id: product.id })} className={`w-full text-left ${best ? "block" : "flex gap-3 p-3 pr-16"}`}>
        <ProductImage product={product} className={best ? "aspect-[16/10] w-full" : "size-20 shrink-0 rounded-control"} />
        <span className={`block min-w-0 ${best ? "p-4 pb-3" : ""}`}>
          <span className={`flex flex-wrap items-center gap-x-2 font-bold text-forest ${best ? "text-2xl" : "text-[17px]"}`}>
            {etb(product.priceEtb)}
            {item.overBudget && <span className="rounded-full bg-clay-tint px-2 py-0.5 text-xs font-semibold text-clay">{t("assistant.overBudget")}</span>}
          </span>
          <span className="block leading-snug font-semibold">{product.name}</span>
          <span className="block text-[13px] text-muted">{shortSpecs(product.specs) || t("common.specsNotListed")}</span>
          <span className="block text-[13px] text-muted">
            {conditionLabel(product.condition)}
          </span>
          <ShopName shop={product.shop} className="mt-1" />
          <MarketNote product={product} className="mt-0.5" />
          <ChannelTag sourceUrl={product.sourceUrl} className="mt-1" />
          <span className="mt-1 flex flex-wrap gap-x-3 text-[13px] text-muted">
            <Availability available={product.available} />
            {product.confirmedAt && <span>{t("product.confirmed", { when: timeAgo(product.confirmedAt) })}</span>}
          </span>
        </span>
      </button>
      {best && <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-saffron px-3 py-1 text-[13px] font-bold text-ink">{t("assistant.best")}</span>}
      <div className="absolute top-2.5 right-2.5">
        <CompareToggle product={product} />
      </div>
      {(item.reason || product.isSample) && (
        <div className="mx-4 space-y-1 border-t border-line py-3 text-[15px]">
          {item.reason && <p>{item.reason}</p>}
          {item.tradeOff && <p className="text-muted">{t("assistant.tradeOff")} {item.tradeOff}</p>}
          {product.isSample && <SampleTag className="inline-block" />}
        </div>
      )}
    </li>
  );
}

/** Typing dots at once. The API answers only at the end, so the words follow the usual time of each step of a search. */
function Progress() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timers = [2500, 5000, 8000].map((after, index) => setTimeout(() => setStep(index + 1), after));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div role="status" className="animate-rise flex w-fit items-center gap-3 rounded-card rounded-bl-sm bg-surface px-4 py-3.5 shadow-card">
      <span className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((dot) => (
          <span key={dot} className="size-2 animate-bounce rounded-full bg-forest" style={{ animationDelay: `${dot * 140}ms` }} />
        ))}
      </span>
      <span className={step ? "text-sm font-medium text-muted" : "sr-only"}>{t((["assistant.searching", "assistant.searching", "assistant.comparing", "assistant.preparing"] as const)[step])}</span>
    </div>
  );
}

export default function Assistant() {
  const { chat, thinking, chatError, sendToAssistant, setCompared, go, openSearch } = useShared();
  const listings = useLoad(api.products, "products");
  const [text, setText] = useState("");
  const latest = useRef<HTMLParagraphElement>(null);
  const last = chat[chat.length - 1];

  useEffect(() => {
    // Keep the question at the top, so the answer reads from its beginning.
    latest.current?.scrollIntoView({ block: "start" });
  }, [chat.length, thinking]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || thinking) return;
    sendToAssistant(text);
    setText("");
  }

  return (
    <div className="flex min-h-[calc(100dvh-6rem)] flex-col">
      <header className="sticky top-0 z-20 bg-ivory/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-14 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <h1 className="text-xl font-bold">{t("assistant.title")}</h1>
          {chat.length > 0 && (
            <button type="button" onClick={() => openSearch(null)} className="flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-forest">
              <Plus size={16} /> {t("assistant.new")}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-4" aria-live="polite">
        {!chat.length && !thinking && (
          <div className="my-auto py-4">
            <span className="grid size-14 place-items-center rounded-card bg-forest-deep text-saffron">
              <Sparkles size={26} />
            </span>
            <h2 className="mt-4 text-[26px] leading-tight font-bold tracking-tight text-balance">{t("assistant.empty")}</h2>
            <p className="mt-1.5 text-[15px] text-pretty text-muted">{t("assistant.emptyText")}</p>
            <ul className="mt-5 space-y-2" aria-label={t("home.examples")}>
              {EXAMPLES.map((example) => (
                <li key={example}>
                  <button type="button" onClick={() => sendToAssistant(t(example))} className="panel flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left font-medium transition-transform duration-150 active:scale-[0.98]">
                    {t(example)} <ArrowUpRight size={18} className="shrink-0 text-forest" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {chat.map((entry, index) => {
          const picks = entry.role === "assistant" ? refresh(entry.recommendations, entry.maxPriceEtb, listings.data) : [];
          return entry.role === "shopper" ? (
            <p key={index} ref={index >= chat.length - 2 ? latest : undefined} className="ml-auto animate-rise scroll-mt-20 w-fit max-w-[85%] rounded-card rounded-br-sm bg-forest px-3.5 py-2.5 whitespace-pre-wrap text-surface">
              {entry.text}
            </p>
          ) : (
            <div key={index} className="space-y-3">
              <p className={`animate-rise w-fit max-w-[90%] rounded-card rounded-bl-sm px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${entry.mode === "fallback" ? "bg-gold-tint text-[15px] text-gold" : "bg-surface shadow-card"}`}>
                {entry.text}
              </p>
              {entry.closest && picks.length > 0 && <p className="text-sm font-semibold text-gold">{t("assistant.closest")}</p>}
              {picks.length > 0 && (
                <ul className="space-y-3">
                  {picks.map((item, position) => (
                    <Pick key={item.product.id} item={item} best={entry.mode === "ai" && !entry.closest && position === 0 && picks.length > 1} />
                  ))}
                </ul>
              )}
              {picks.length > 1 && (
                <button
                  type="button"
                  className="btn-secondary w-full"
                  onClick={() => {
                    setCompared(picks.slice(0, MAX_COMPARED).map((item) => item.product));
                    go({ name: "compare" });
                  }}
                >
                  <Scale size={18} /> {t("assistant.compare")}
                </button>
              )}
            </div>
          );
        })}
        {thinking && <Progress />}
        {chatError && <ErrorNote message={chatError} />}
        {!thinking && last?.role === "assistant" && last.followUps.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {last.followUps.map((item) => (
              <button key={item} type="button" onClick={() => sendToAssistant(item)} className="chip shrink py-2 text-left">
                {item}
              </button>
            ))}
          </div>
        )}
        <p className="mt-auto pt-2 text-center text-xs text-pretty text-muted">{t("assistant.subtitle")}</p>
      </main>

      <div className="sticky bottom-[calc(4.5rem+max(0px,env(safe-area-inset-bottom)-0.75rem))] z-30 bg-linear-to-b from-transparent to-ivory to-35% px-3 pt-4 pb-3">
        <form onSubmit={submit} className="mx-auto flex w-full max-w-3xl gap-2 rounded-full bg-surface p-1.5 pl-5 shadow-float">
          <input
            aria-label={t("assistant.input")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={1000}
            enterKeyHint="send"
            placeholder={t("assistant.placeholder")}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          <button type="submit" disabled={!text.trim() || thinking} aria-label={t("common.send")} className="grid size-12 shrink-0 place-items-center rounded-full bg-saffron text-ink transition duration-150 active:scale-90 disabled:bg-line disabled:text-muted">
            <ArrowUp size={22} strokeWidth={2.4} />
          </button>
        </form>
      </div>
    </div>
  );
}
