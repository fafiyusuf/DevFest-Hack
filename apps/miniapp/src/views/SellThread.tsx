import { SendHorizontal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { t } from "../../../shared/i18n";
import type { Escalation, SellerThread } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { merchant } from "../api";
import { ErrorNote, Loading, TopBar } from "../components/ui";
import { useAction } from "./Sell";

/** Answering here lets the agent carry on. Writing below takes over instead. */
function AgentQuestion({ question, busy, onAnswer }: { question: Escalation; busy: boolean; onAnswer: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (text.trim()) onAnswer(text.trim());
      }}
      className="space-y-2 rounded-card bg-gold-tint p-3"
    >
      <p>
        <span className="font-semibold text-gold">{t("s.enq.agentAsks")}</span> <span className="font-semibold">{question.question}</span>
      </p>
      {question.customerText !== question.question && (
        <p className="text-sm">
          {t("s.enq.customerWrote")} “{question.customerText}”
        </p>
      )}
      <textarea aria-label={t("s.enq.answer")} rows={2} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} placeholder={t("s.enq.answerHint")} className="field" />
      <button type="submit" disabled={busy || !text.trim()} className="btn-primary w-full">
        {t("s.enq.answer")}
      </button>
      <p className="text-sm text-muted">{t("s.enq.answerNote")}</p>
    </form>
  );
}

export default function SellThread({ id }: { id: string }) {
  const threads = useLoad(merchant.threads, "seller-threads", 5000);
  const { busy, error, run } = useAction();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const thread = threads.data?.find((item) => item.id === id);
  const count = thread?.messages.length;
  useEffect(() => {
    // The braces matter: newer browsers return a promise here, and React would take it for a cleanup function.
    end.current?.scrollIntoView({ block: "end" });
  }, [count]);

  if (!thread) {
    return (
      <>
        <TopBar title={t("thread.title")} />
        <div className="p-4">
          {threads.loading ? <Loading label={t("activity.loading")} /> : <ErrorNote message={threads.error ?? t("error.notFound")} onRetry={threads.reload} />}
        </div>
      </>
    );
  }

  const change = (action: () => Promise<SellerThread>) =>
    run(async () => {
      const next = await action();
      threads.setData((threads.data ?? []).map((item) => (item.id === next.id ? next : item)));
    });
  const [latest] = thread.escalations;
  const save = (question: Escalation, keep: boolean) =>
    void run(async () => {
      const { result } = await merchant.saveAnswer(question.id, keep);
      setNotice(t(result === "saved" ? "bot.saved" : result === "price" ? "bot.notSavedPrice" : result === "personal" ? "bot.notSavedPersonal" : "bot.notSaved"));
      await threads.reload();
    });

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title={thread.shopperName ?? t("s.shopper")}>
        {thread.status === "seller" && (
          <button type="button" disabled={busy} onClick={() => void change(() => merchant.handBack(id))} className="min-h-11 px-2 text-sm font-semibold text-forest">
            {t("s.enq.handBack")}
          </button>
        )}
      </TopBar>
      <p className="mx-auto w-[calc(100%-2rem)] max-w-3xl rounded-control bg-surface px-3.5 py-2.5 text-[15px] font-semibold shadow-card">{thread.product.name}</p>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-4" aria-live="polite">
        {thread.messages.map((message) => {
          if (message.role === "system") {
            return (
              <p key={message.id} className="rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">
                {t("s.enq.failed")}
              </p>
            );
          }
          const buyer = message.role === "shopper";
          return (
            <div key={message.id} className={`w-fit max-w-[85%] ${buyer ? "" : "ml-auto"}`}>
              {!buyer && <p className="mb-1 text-right text-[13px] font-semibold text-muted">{t(message.role === "agent" ? "s.thread.ai" : "s.enq.you")}</p>}
              <p className={`rounded-card px-3.5 py-2.5 whitespace-pre-wrap ${buyer ? "bg-surface shadow-card" : message.role === "agent" ? "bg-forest-tint" : "bg-forest text-surface"}`}>
                {message.text}
              </p>
            </div>
          );
        })}
        {thread.escalations
          .filter((question) => question.status === "open")
          .map((question) => (
            <AgentQuestion key={question.id} question={question} busy={busy} onAnswer={(answer) => void change(() => merchant.answer(question.id, answer))} />
          ))}
        {latest?.status === "answered" && latest.saveState === "offered" && (
          <div className="space-y-2 rounded-card bg-forest-tint p-3">
            <p>
              {t("s.enq.saveQuestion")} <span className="font-semibold">“{latest.sellerAnswer}”</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => save(latest, true)} className="btn-primary">
                {t("bot.save")}
              </button>
              <button type="button" disabled={busy} onClick={() => save(latest, false)} className="btn-secondary">
                {t("bot.dontSave")}
              </button>
            </div>
          </div>
        )}
        {notice && <p className="text-sm text-muted">{notice}</p>}
        {error && <ErrorNote message={error} />}
        <div ref={end} className="scroll-mb-32" />
      </main>
      <form
        onSubmit={async (event: FormEvent) => {
          event.preventDefault();
          if (text.trim() && (await change(() => merchant.reply(id, text.trim())))) setText("");
        }}
        className="sticky bottom-0 border-t border-line bg-ivory p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto max-w-3xl">
          <p className="mb-2 text-[13px] text-muted">{t(thread.status === "seller" ? "s.enq.paused" : "s.enq.pauses")}</p>
          <div className="flex gap-2">
            <input aria-label={t("s.enq.reply")} value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} enterKeyHint="send" placeholder={t("s.enq.write")} className="field" />
            <button type="submit" disabled={busy || !text.trim()} aria-label={t("common.send")} className="btn-primary w-12 shrink-0 px-0">
              <SendHorizontal size={18} />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
