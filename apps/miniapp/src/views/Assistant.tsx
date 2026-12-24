import { Scale, SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { capitalize, etb, shortSpecs } from "../../../shared/format";
import type { Recommendation } from "../api";
import { CompareToggle } from "../components/ProductCard";
import { Availability, Empty, ErrorNote, Loading, ProductImage, SampleTag } from "../components/ui";
import { MAX_COMPARED, useShared } from "../nav";

function Pick({ item, best }: { item: Recommendation; best: boolean }) {
  const { go } = useShared();
  const { product } = item;
  return (
    <li className="panel overflow-hidden">
      <div className="flex gap-3 p-3">
        <button type="button" onClick={() => go({ name: "product", id: product.id })} className="flex min-w-0 flex-1 gap-3 text-left">
          <ProductImage product={product} className="size-20 shrink-0 rounded-control" />
          <span className="min-w-0">
            {best && <span className="block text-[13px] font-semibold text-emerald">Best match</span>}
            <span className="block leading-snug font-semibold">{product.name}</span>
            <span className="block text-[17px] font-bold text-forest">{etb(product.priceEtb)}</span>
            <span className="block text-[13px] text-muted">{shortSpecs(product.specs) || "Specifications not listed"}</span>
            <span className="block text-[13px] text-muted">
              {capitalize(product.condition)}, {product.shop.name}
            </span>
            <Availability available={product.available} />
          </span>
        </button>
        <CompareToggle product={product} />
      </div>
      {(item.reason || product.isSample) && (
        <div className="space-y-1 border-t border-line px-3 py-2.5 text-[15px]">
          {item.reason && <p>{item.reason}</p>}
          {item.tradeOff && <p className="text-muted">Keep in mind: {item.tradeOff}</p>}
          {product.isSample && <SampleTag className="inline-block" />}
        </div>
      )}
    </li>
  );
}

export default function Assistant() {
  const { chat, thinking, chatError, sendToAssistant, setCompared, go } = useShared();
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
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-ivory px-4 py-3">
        <h1 className="text-[17px] font-semibold">Shopping assistant</h1>
        <p className="text-[13px] text-muted">AI answers, based only on listings in Gebeya. Check details with the shop.</p>
      </header>

      <main className="flex-1 space-y-4 px-4 py-4" aria-live="polite">
        {!chat.length && !thinking && (
          <Empty title="Describe what you need" text="Mention your budget and what you will use it for. English and Amharic both work." />
        )}
        {chat.map((entry, index) =>
          entry.role === "shopper" ? (
            <p key={index} ref={index >= chat.length - 2 ? latest : undefined} className="ml-auto scroll-mt-24 w-fit max-w-[85%] rounded-card rounded-br-sm bg-forest px-3.5 py-2.5 whitespace-pre-wrap text-surface">
              {entry.text}
            </p>
          ) : (
            <div key={index} className="space-y-3">
              <p className={`leading-relaxed whitespace-pre-wrap ${entry.mode === "fallback" ? "rounded-control bg-gold-tint px-3 py-2.5 text-[15px] text-gold" : ""}`}>
                {entry.text}
              </p>
              {entry.recommendations.length > 0 && (
                <ul className="space-y-3">
                  {entry.recommendations.map((item, position) => (
                    <Pick key={item.product.id} item={item} best={entry.mode === "ai" && position === 0 && entry.recommendations.length > 1} />
                  ))}
                </ul>
              )}
              {entry.recommendations.length > 1 && (
                <button
                  type="button"
                  className="btn-secondary w-full"
                  onClick={() => {
                    setCompared(entry.recommendations.slice(0, MAX_COMPARED).map((item) => item.product));
                    go({ name: "compare" });
                  }}
                >
                  <Scale size={18} /> Compare {entry.recommendations.length > MAX_COMPARED ? "the top 3" : "these"} side by side
                </button>
              )}
            </div>
          ),
        )}
        {thinking && <Loading label="Checking the listings" />}
        {chatError && <ErrorNote message={chatError} />}
        {!thinking && last?.role === "assistant" && last.followUps.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {last.followUps.map((item) => (
              <button key={item} type="button" onClick={() => sendToAssistant(item)} className="min-h-10 rounded-full border border-line bg-surface px-3.5 py-2 text-left text-sm font-medium">
                {item}
              </button>
            ))}
          </div>
        )}
      </main>

      <form onSubmit={submit} className="sticky bottom-16 flex gap-2 border-t border-line bg-ivory p-3">
        <input
          aria-label="Message to the assistant"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={1000}
          enterKeyHint="send"
          placeholder="What do you need?"
          className="field"
        />
        <button type="submit" disabled={!text.trim() || thinking} aria-label="Send" className="btn-primary w-12 shrink-0 px-0">
          <SendHorizontal size={18} />
        </button>
      </form>
    </div>
  );
}
