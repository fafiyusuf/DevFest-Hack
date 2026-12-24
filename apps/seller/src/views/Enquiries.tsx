import { App, Button, Input, Segmented } from "antd";
import { ArrowLeft, Bot, Hand } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { etb, timeAgo } from "../../../shared/format";
import type { Message } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type Thread } from "../api";
import { href, useSession } from "../nav";
import { Empty, Loaded, PageHeader, StockTag, ThreadTag, Thumb } from "../ui";

function Bubble({ message, shopper }: { message: Message; shopper: string }) {
  if (message.role === "system") {
    return <p className="rounded-control bg-gold-tint px-3 py-2 text-sm text-gold">The AI agent could not answer, so this was passed to you. The shopper was told.</p>;
  }
  const incoming = message.role === "shopper";
  const sender = incoming ? shopper : message.role === "agent" ? "AI agent" : "You";
  const style = incoming ? "border border-line bg-surface" : message.role === "agent" ? "bg-forest-tint" : "bg-forest text-surface";
  return (
    <div className={`w-fit max-w-[80%] ${incoming ? "" : "ml-auto"}`}>
      <p className={`mb-1 text-[13px] text-muted ${incoming ? "" : "text-right"}`}>
        {sender}, {timeAgo(message.createdAt).toLowerCase()}
        {message.escalated && <span className="font-semibold text-gold"> (asked for your help)</span>}
      </p>
      <p className={`rounded-card px-3.5 py-2.5 whitespace-pre-wrap ${style}`}>{message.text}</p>
    </div>
  );
}

function Detail({ thread, onChange }: { thread: Thread; onChange: (thread: Thread) => void }) {
  const { message } = App.useApp();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const shopper = thread.shopperName ?? "Shopper";

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [thread.messages.length]);

  async function run(action: () => Promise<Thread>) {
    setBusy(true);
    try {
      onChange(await action());
      return true;
    } catch (cause) {
      void message.error(errorText(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const send = async () => {
    if (text.trim() && (await run(() => api.reply(thread.id, text.trim())))) setText("");
  };

  return (
    <section className="flex min-h-0 flex-col" aria-label={`Conversation with ${shopper}`}>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <a href={href("enquiries")} aria-label="All enquiries" className="grid size-9 place-items-center lg:hidden">
          <ArrowLeft size={20} />
        </a>
        <Thumb product={thread.product} />
        <div className="min-w-40 flex-1">
          <p className="font-semibold">{shopper}</p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {thread.product.name}, {etb(thread.product.priceEtb)} <StockTag available={thread.product.available} />
          </p>
        </div>
        {thread.status === "seller" ? (
          <Button disabled={busy} icon={<Bot size={17} />} onClick={() => run(() => api.setThreadStatus(thread.id, "ai"))}>
            Hand back to AI agent
          </Button>
        ) : (
          <Button disabled={busy} icon={<Hand size={17} />} onClick={() => run(() => api.setThreadStatus(thread.id, "seller"))}>
            Take over
          </Button>
        )}
      </header>
      {thread.status === "needs_seller" && (
        <p className="border-b border-line bg-gold-tint px-4 py-2.5 text-gold">
          <span className="font-semibold">Needs you:</span> {thread.escalationReason ?? "The agent was not sure of the answer."}
        </p>
      )}
      <div ref={log} className="flex-1 space-y-4 overflow-y-auto bg-ivory/60 p-4" aria-live="polite">
        {thread.messages.map((item) => (
          <Bubble key={item.id} message={item} shopper={shopper} />
        ))}
      </div>
      <div className="border-t border-line p-3">
        <Input.TextArea
          aria-label="Your reply"
          autoSize={{ minRows: 2, maxRows: 6 }}
          maxLength={1000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Write a reply"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">{thread.status === "seller" ? "The AI agent is paused here." : "Replying pauses the AI agent in this conversation."}</p>
          <Button type="primary" disabled={!text.trim()} loading={busy} onClick={send}>
            Send reply
          </Button>
        </div>
      </div>
    </section>
  );
}

export default function Enquiries({ selectedId }: { selectedId: string | null }) {
  const { refreshCounts } = useSession();
  const threads = useLoad(api.threads, "threads", 5000);
  const [filter, setFilter] = useState("all");

  return (
    <>
      <PageHeader title="Enquiries" text="Your AI agent answers first. Step in whenever you like." />
      <Loaded from={threads}>
        {(rows) => {
          if (!rows.length) return <Empty title="No enquiries yet" text="When a shopper asks about one of your products, the conversation shows up here." />;
          const visible = filter === "all" ? rows : rows.filter((thread) => thread.status === filter);
          const selected = rows.find((thread) => thread.id === selectedId);
          const update = (next: Thread) => {
            threads.setData(rows.map((thread) => (thread.id === next.id ? next : thread)));
            refreshCounts();
          };
          return (
            <div className="panel grid h-[calc(100dvh-12rem)] min-h-120 overflow-hidden lg:grid-cols-[340px_minmax(0,1fr)]">
              <div className={`flex min-h-0 flex-col border-line lg:border-r ${selected ? "max-lg:hidden" : ""}`}>
                <div className="border-b border-line p-3">
                  <Segmented
                    block
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: "all", label: "All" },
                      { value: "needs_seller", label: "Waiting" },
                      { value: "ai", label: "AI" },
                      { value: "seller", label: "You" },
                    ]}
                  />
                </div>
                <ul className="flex-1 divide-y divide-line overflow-y-auto">
                  {!visible.length && <li className="p-6 text-center text-muted">None right now</li>}
                  {visible.map((thread) => (
                    <li key={thread.id}>
                      <a
                        href={href("enquiries", thread.id)}
                        aria-current={thread.id === selected?.id ? "true" : undefined}
                        className={`block px-4 py-3 ${thread.id === selected?.id ? "bg-forest-tint" : "hover:bg-ivory"}`}
                      >
                        <span className="flex justify-between gap-2">
                          <span className="font-semibold">{thread.shopperName ?? "Shopper"}</span>
                          <span className="text-[13px] text-muted">{timeAgo(thread.updatedAt)}</span>
                        </span>
                        <span className="block truncate text-sm text-muted">{thread.product.name}</span>
                        <span className="my-1 block truncate">{thread.messages.findLast((item) => item.role === "shopper")?.text}</span>
                        <ThreadTag status={thread.status} />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
              {selected ? (
                <Detail key={selected.id} thread={selected} onChange={update} />
              ) : (
                <div className="hidden place-items-center text-muted lg:grid">Choose a conversation</div>
              )}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
