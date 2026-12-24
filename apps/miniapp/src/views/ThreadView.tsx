import { SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { etb } from "../../../shared/format";
import type { Message } from "../../../shared/types";
import { api, type Product, type Thread } from "../api";
import { ErrorNote, Loading, ProductImage, TopBar } from "../components/ui";
import { useShared } from "../nav";
import { useLoad } from "../../../shared/useLoad";

const SENDER: Record<Message["role"], string> = { shopper: "You", agent: "Shop's AI agent", seller: "Seller", system: "Gebeya AI" };

const SUGGESTIONS = ["Is it available now?", "Do you deliver, and what does it cost?", "Can you lower the price?"];

function Bubble({ message }: { message: Pick<Message, "role" | "text"> }) {
  if (message.role === "system") return <p className="rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">{message.text}</p>;
  const mine = message.role === "shopper";
  return (
    <div className={`w-fit max-w-[85%] ${mine ? "ml-auto" : ""}`}>
      {!mine && <p className={`mb-1 text-[13px] font-semibold ${message.role === "seller" ? "text-forest" : "text-muted"}`}>{SENDER[message.role]}</p>}
      <p className={`rounded-card px-3.5 py-2.5 whitespace-pre-wrap ${mine ? "rounded-br-sm bg-forest text-surface" : "rounded-bl-sm border border-line bg-surface"}`}>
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
  product: Pick<Product, "name" | "priceEtb" | "imageUrl">;
  shopName: string;
  thread: Thread | undefined;
  send: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState("");
  const [error, setError] = useState("");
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
      await send(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the message");
      setText(message);
    } finally {
      setSending("");
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={shopName} />
      <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <ProductImage product={product} className="size-11 shrink-0 rounded-control" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold">{product.name}</p>
          <p className="text-sm text-muted">{etb(product.priceEtb)}</p>
        </div>
      </div>

      <main className="flex-1 space-y-4 px-4 py-4" aria-live="polite">
        <p className="text-sm text-muted">The shop's AI agent answers first, using only what the shop has published. The seller can step in at any time.</p>
        {messages.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}
        {/* The poll can deliver the stored message before the answer arrives. */}
        {sending && messages.at(-1)?.text !== sending && <Bubble message={{ role: "shopper", text: sending }} />}
        {sending && <p className="text-sm text-muted" role="status">{thread?.status === "seller" ? "Sending…" : "The shop's agent is writing…"}</p>}
        {!sending && thread?.status === "needs_seller" && (
          <p className="rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold" role="status">
            The seller has been asked to answer this. The reply will appear here.
          </p>
        )}
        {error && <ErrorNote message={error} />}
        {!thread && !sending && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((item) => (
              <button key={item} type="button" onClick={() => void submit(item)} className="min-h-10 rounded-full border border-line bg-surface px-3.5 text-sm font-medium">
                {item}
              </button>
            ))}
          </div>
        )}
        <div ref={end} className="scroll-mb-24" />
      </main>

      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void submit(text);
        }}
        className="sticky bottom-0 flex gap-2 border-t border-line bg-ivory p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <input aria-label="Message to the shop" value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} enterKeyHint="send" placeholder="Ask about this product" className="field" />
        <button type="submit" disabled={!text.trim() || Boolean(sending)} aria-label="Send" className="btn-primary w-12 shrink-0 px-0">
          <SendHorizontal size={18} />
        </button>
      </form>
    </div>
  );
}

export function ThreadView({ id }: { id: string }) {
  const { data, error, reload, setData } = useLoad(() => api.thread(id), `thread-${id}`, 4000);
  if (!data) {
    return (
      <>
        <TopBar title="Conversation" />
        {error ? (
          <div className="p-4">
            <ErrorNote message={error} onRetry={reload} />
          </div>
        ) : (
          <Loading label="Loading conversation" />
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
  if (threads.loading) {
    return (
      <>
        <TopBar title={product.shop.name} />
        <Loading label="Opening conversation" />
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
