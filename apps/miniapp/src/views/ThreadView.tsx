import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { etb } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import type { Message } from "../../../shared/types";
import { api, type Product, type Thread } from "../api";
import { ErrorNote, Loading, OrderBadge, ProductImage, TopBar } from "../components/ui";
import { useShared } from "../nav";
import { askToMessage } from "../telegram";
import { useLoad } from "../../../shared/useLoad";

const SENDER: Record<Message["role"], TextKey> = { shopper: "thread.you", agent: "thread.agent", seller: "thread.sellerName", system: "thread.agent" };

const SUGGESTIONS: TextKey[] = ["thread.suggest1", "thread.suggest2", "thread.suggest3"];

/** So the bot can tell the shopper when the owner replies. */
let asked = false;
async function askOnce() {
  if (asked) return;
  asked = true;
  await askToMessage();
}

function Bubble({ message }: { message: Pick<Message, "role" | "text"> }) {
  if (message.role === "system") return <p className="rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">{message.text}</p>;
  const mine = message.role === "shopper";
  return (
    <div className={`animate-rise w-fit max-w-[85%] ${mine ? "ml-auto" : ""}`}>
      {!mine && <p className={`mb-1 text-[13px] font-semibold ${message.role === "seller" ? "text-forest" : "text-muted"}`}>{t(SENDER[message.role])}</p>}
      <p className={`rounded-card px-3.5 py-2.5 whitespace-pre-wrap ${mine ? "rounded-br-sm bg-forest text-surface" : "rounded-bl-sm bg-surface shadow-card"}`}>
        {message.text}
      </p>
    </div>
  );
}

function Conversation({
  product,
  shopName,
  thread,
  send,
}: {
  product: Pick<Product, "id" | "name" | "priceEtb" | "imageUrl">;
  shopName: string;
  thread: Thread | undefined;
  send: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState("");
  const [error, setError] = useState("");
  const { go } = useShared();
  const orders = useLoad(api.orders, "orders", 8000);
  const order = orders.data?.find((item) => item.product.id === product.id);
  const end = useRef<HTMLDivElement>(null);
  const messages = thread?.messages ?? [];

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, sending]);

  async function submit(value: string) {
    const message = value.trim();
    if (!message || sending) return;
    setSending(message);
    setError("");
    setText("");
    try {
      await askOnce();
      await send(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("error.generic"));
      setText(message);
    } finally {
      setSending("");
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={shopName} />
      <div className="mx-auto w-full max-w-3xl px-4">
        <div className="flex items-center gap-3 rounded-card bg-surface p-2.5 shadow-card">
          <ProductImage product={product} className="size-11 shrink-0 rounded-control" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{product.name}</p>
            <p className="text-sm text-muted">{etb(product.priceEtb)}</p>
            {thread?.yourPriceEtb && <p className="text-sm font-semibold text-emerald">{t("thread.yourPrice", { price: etb(thread.yourPriceEtb) })}</p>}
          </div>
        </div>
      </div>

      {order && (
        <div className="sticky top-14 z-10 mx-auto w-full max-w-3xl bg-ivory px-4 pt-2 pb-1">
          <div className="rounded-control border border-line bg-surface px-3 py-2.5 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <OrderBadge status={order.status} />
              <button type="button" onClick={() => go({ name: "activity", tab: "requests" })} className="text-sm font-semibold text-forest underline underline-offset-2">
                {t("activity.requests")}
              </button>
            </div>
            {order.status === "confirmed" && (
              <p className="mt-1 line-clamp-1 text-sm text-muted">{order.sellerNote || t("activity.confirmed")}</p>
            )}
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-4" aria-live="polite">
        <p className="text-sm text-muted">{t("thread.intro")}</p>
        {messages.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}
        {/* The poll can deliver the stored message before the answer arrives. */}
        {sending && messages.at(-1)?.text !== sending && <Bubble message={{ role: "shopper", text: sending }} />}
        {sending && <p className="text-sm text-muted" role="status">{t(thread?.status === "seller" ? "request.sending" : "thread.writing")}</p>}
        {!sending && thread?.status === "needs_seller" && (
          <p className="rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold" role="status">
            {t("thread.needsSeller")}
          </p>
        )}
        {error && <ErrorNote message={error} />}
        {!thread && !sending && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((item) => (
              <button key={item} type="button" onClick={() => void submit(t(item))} className="chip shrink text-left">
                {t(item)}
              </button>
            ))}
          </div>
        )}
        <div ref={end} className="scroll-mb-24" />
      </main>

      <div className="sticky bottom-0 z-10 bg-linear-to-b from-transparent to-ivory to-35% px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void submit(text);
          }}
          className="mx-auto flex w-full max-w-3xl gap-2 rounded-full bg-surface p-1.5 pl-5 shadow-float"
        >
          <input aria-label={t("thread.input")} value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} enterKeyHint="send" placeholder={t("thread.placeholder")} className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" />
          <button type="submit" disabled={!text.trim() || Boolean(sending)} aria-label={t("common.send")} className="grid size-12 shrink-0 place-items-center rounded-full bg-saffron text-ink transition duration-150 active:scale-90 disabled:bg-line disabled:text-muted">
            <ArrowUp size={22} strokeWidth={2.4} />
          </button>
        </form>
      </div>
    </div>
  );
}

export function ThreadView({ id }: { id: string }) {
  const { data, error, reload, setData } = useLoad(() => api.thread(id), `thread-${id}`, 4000);
  if (!data) {
    return (
      <>
        <TopBar title={t("thread.title")} />
        {error ? (
          <div className="p-4">
            <ErrorNote message={error} onRetry={reload} />
          </div>
        ) : (
          <Loading label={t("activity.loading")} />
        )}
      </>
    );
  }
  return <Conversation product={data.product} shopName={data.shop.name} thread={data} send={async (text) => setData(await api.sendMessage(id, text))} />;
}

/** The first message creates the thread, or continues the one that already exists for this product. */
export function NewThread({ product }: { product: Product }) {
  const { replace } = useShared();
  const threads = useLoad(api.threads, "threads");
  const existing = threads.data?.find((thread) => thread.product.id === product.id);
  if (existing) return <ThreadView id={existing.id} />;
  if (!threads.fresh) {
    return (
      <>
        <TopBar title={product.shop.name} />
        <Loading label={t("activity.loading")} />
      </>
    );
  }
  return (
    <Conversation
      product={product}
      shopName={product.shop.name}
      thread={undefined}
      send={async (text) => {
        const thread = await api.ask(product.id, text);
        replace({ name: "thread", id: thread.id });
      }}
    />
  );
}
