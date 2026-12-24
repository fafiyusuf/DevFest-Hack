import { App, Button, Input, Segmented } from "antd";
import { ArrowLeft, Bot, Hand } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { etb, timeAgo } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import type { Message } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type Escalation, type Thread } from "../api";
import { href, useSession } from "../nav";
import { Empty, Loaded, PageHeader, StockTag, ThreadTag, Thumb } from "../ui";
import Trace from "./Trace";

function Bubble({ message, shopper }: { message: Message; shopper: string }) {
  if (message.role === "system") {
    return <p className="rounded-control bg-gold-tint px-3 py-2 text-sm text-gold">{t("s.enq.failed")}</p>;
  }
  const incoming = message.role === "shopper";
  const sender = incoming ? shopper : t(message.role === "agent" ? "s.thread.ai" : "s.enq.you");
  const style = incoming ? "border border-line bg-surface" : message.role === "agent" ? "bg-forest-tint" : "bg-forest text-surface";
  return (
    <div className={`w-fit max-w-[80%] ${incoming ? "" : "ml-auto"}`}>
      <p className={`mb-1 text-[13px] text-muted ${incoming ? "" : "text-right"}`}>
        {sender}, {timeAgo(message.createdAt).toLowerCase()}
        {message.escalated && <span className="font-semibold text-gold"> ({t("s.enq.askedYou")})</span>}
      </p>
      <p className={`rounded-card px-3.5 py-2.5 whitespace-pre-wrap ${style}`}>{message.text}</p>
    </div>
  );
}

/** Answering here resumes the agent. Writing below takes over instead. */
function OwnerQuestion({ question, busy, onAnswer }: { question: Escalation; busy: boolean; onAnswer: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  return (
    <div className="border-b border-line bg-gold-tint px-4 py-3">
      <p>
        <span className="font-semibold text-gold">{t("s.enq.agentAsks")}</span> <span className="font-semibold">{question.question}</span>
      </p>
      {question.customerText !== question.question && (
        <p className="text-sm">
          {t("s.enq.customerWrote")} “{question.customerText}”
        </p>
      )}
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim()) void onAnswer(text.trim());
        }}
      >
        <Input aria-label={t("s.enq.answer")} value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} placeholder={t("s.enq.answerHint")} />
        <Button type="primary" htmlType="submit" loading={busy} disabled={!text.trim()}>
          {t("s.enq.answer")}
        </Button>
      </form>
      <p className="mt-1.5 text-sm text-muted">{t("s.enq.answerNote")}</p>
    </div>
  );
}

function SaveOffer({ question, onDone }: { question: Escalation; onDone: () => void }) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  async function decide(save: boolean) {
    setBusy(true);
    try {
      const { result } = await api.saveAnswer(question.id, save);
      void message.info(t(result === "saved" ? "bot.saved" : result === "price" ? "bot.notSavedPrice" : result === "personal" ? "bot.notSavedPersonal" : "bot.notSaved"));
    } catch (cause) {
      void message.error(errorText(cause));
    }
    setBusy(false);
    onDone();
  }
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-forest-tint px-4 py-2.5">
      <p className="min-w-48 flex-1">
        {t("s.enq.saveQuestion")} <span className="font-semibold">“{question.sellerAnswer}”</span>
      </p>
      <Button type="primary" loading={busy} onClick={() => decide(true)}>
        {t("bot.save")}
      </Button>
      <Button disabled={busy} onClick={() => decide(false)}>
        {t("bot.dontSave")}
      </Button>
    </div>
  );
}

function Detail({ thread, onChange, onReload }: { thread: Thread; onChange: (thread: Thread) => void; onReload: () => void }) {
  const { message } = App.useApp();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const shopper = thread.shopperName ?? t("s.shopper");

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
    <section className="flex min-h-0 flex-col" aria-label={t("s.enq.with", { name: shopper })}>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <a href={href("enquiries")} aria-label={t("s.enq.back")} className="grid size-9 place-items-center lg:hidden">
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
            {t("s.enq.handBack")}
          </Button>
        ) : (
          <Button disabled={busy} icon={<Hand size={17} />} onClick={() => run(() => api.setThreadStatus(thread.id, "seller"))}>
            {t("s.enq.takeOver")}
          </Button>
        )}
      </header>
      {thread.escalations
        .filter((item) => item.status === "open")
        .map((item) => (
          <OwnerQuestion key={item.id} question={item} busy={busy} onAnswer={(answer) => run(() => api.answer(item.id, answer))} />
        ))}
      {thread.escalations[0]?.status === "answered" && thread.escalations[0].saveState === "offered" && <SaveOffer question={thread.escalations[0]} onDone={onReload} />}
      <div ref={log} className="flex-1 space-y-4 overflow-y-auto bg-ivory/60 p-4" aria-live="polite">
        {thread.messages.map((item) => (
          <Bubble key={item.id} message={item} shopper={shopper} />
        ))}
        <Trace runs={thread.runs} />
      </div>
      <div className="border-t border-line p-3">
        <Input.TextArea
          aria-label={t("s.enq.reply")}
          autoSize={{ minRows: 2, maxRows: 6 }}
          maxLength={1000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("s.enq.write")}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted">{t(thread.status === "seller" ? "s.enq.paused" : "s.enq.pauses")}</p>
          <Button type="primary" disabled={!text.trim()} loading={busy} onClick={send}>
            {t("s.enq.sendReply")}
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
      <PageHeader title={t("s.nav.enquiries")} text={t("s.enq.text")} />
      <Loaded from={threads}>
        {(rows) => {
          if (!rows.length) return <Empty title={t("s.enq.none")} text={t("s.enq.noneText")} />;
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
                      { value: "all", label: t("s.enq.all") },
                      { value: "needs_seller", label: t("s.enq.waiting") },
                      { value: "ai", label: t("s.thread.ai") },
                      { value: "seller", label: t("s.enq.you") },
                    ]}
                  />
                </div>
                <ul className="flex-1 divide-y divide-line overflow-y-auto">
                  {!visible.length && <li className="p-6 text-center text-muted">{t("s.enq.noneNow")}</li>}
                  {visible.map((thread) => (
                    <li key={thread.id}>
                      <a
                        href={href("enquiries", thread.id)}
                        aria-current={thread.id === selected?.id ? "true" : undefined}
                        className={`block px-4 py-3 ${thread.id === selected?.id ? "bg-forest-tint" : "hover:bg-ivory"}`}
                      >
                        <span className="flex justify-between gap-2">
                          <span className="font-semibold">{thread.shopperName ?? t("s.shopper")}</span>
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
                <Detail key={selected.id} thread={selected} onChange={update} onReload={threads.reload} />
              ) : (
                <div className="hidden place-items-center text-muted lg:grid">{t("s.enq.choose")}</div>
              )}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
