import { MessageCircle, ReceiptText, Sparkles, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { etb, timeAgo } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import { api, type Order, type Thread } from "../api";
import { Empty, ErrorNote, Loading, OrderBadge, ProductImage, Segments, TelegramOnly } from "../components/ui";
import { useShared, type ActivityTab, type View } from "../nav";
import { useLoad } from "../../../shared/useLoad";

function OrderRow({ order, threadId, onChange }: { order: Order; threadId?: string; onChange: () => void }) {
  const { go } = useShared();
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const open = order.status === "pending" || order.status === "under_review";

  async function cancel() {
    setError("");
    try {
      await api.cancelOrder(order.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("error.generic"));
    }
    setConfirming(false);
    onChange();
  }

  return (
    <li className="panel p-4">
      <div className="flex gap-3">
        <ProductImage product={order.product} className="size-16 shrink-0 rounded-control" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button type="button" onClick={() => go({ name: "product", id: order.product.id })} className="text-left leading-snug font-semibold">
              {order.product.name}
            </button>
            <OrderBadge status={order.status} />
          </div>
          <p className="text-sm text-muted">
            {order.product.shop.name}, {timeAgo(order.createdAt).toLowerCase()}
          </p>
          <p className="text-[15px]">
            {order.quantity} × {order.priceEtb === null ? t("activity.noPrice") : etb(order.priceEtb)}
          </p>
        </div>
      </div>
      {order.sellerNote && (
        <p className="mt-2 rounded-control bg-forest-tint px-3 py-2 text-[15px]">
          <span className="font-semibold">{t("activity.fromShop")}</span> {order.sellerNote}
        </p>
      )}
      {order.status === "confirmed" && !order.sellerNote && <p className="mt-2 text-sm text-muted">{t("activity.confirmed")}</p>}
      {order.status === "confirmed" && (
        <button type="button" onClick={() => go(threadId ? { name: "thread", id: threadId } : { name: "product", id: order.product.id })} className="mt-2 min-h-10 text-sm font-semibold text-forest underline underline-offset-2">
          {t("thread.input")}
        </button>
      )}
      {open && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className="mt-1 min-h-10 text-sm font-semibold text-clay">
          {t("activity.cancel")}
        </button>
      )}
      {confirming && (
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={cancel} className="btn bg-clay text-surface">
            {t("activity.cancelYes")}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="btn-secondary">
            {t("activity.keep")}
          </button>
        </div>
      )}
      {error && (
        <div className="mt-2">
          <ErrorNote message={error} />
        </div>
      )}
    </li>
  );
}

/** An empty list says what to do next, and takes people there. */
function NothingYet({ icon, title, text, action, view }: { icon: LucideIcon; title: string; text: string; action: TextKey; view: View }) {
  const { go } = useShared();
  return (
    <Empty icon={icon} title={title} text={text}>
      <button type="button" onClick={() => go(view)} className="btn-primary">
        {t(action)}
      </button>
    </Empty>
  );
}

const WAITING: Record<Thread["status"], TextKey> = { ai: "thread.ai", needs_seller: "thread.waiting", seller: "thread.seller" };

type Loaded<T> = ReturnType<typeof useLoad<T[]>>;

function Requests({ from: { data, error, loading, reload }, threads }: { from: Loaded<Order>; threads: Thread[] }) {
  if (loading) return <Loading label={t("activity.loading")} />;
  if (!data) return <ErrorNote message={error ?? ""} onRetry={reload} />;
  if (!data.length) return <NothingYet icon={ReceiptText} title={t("activity.noRequests")} text={t("activity.noRequestsText")} action="compare.browse" view={{ name: "home" }} />;
  return (
    <ul className="space-y-3">
      {data.map((order) => (
        <OrderRow key={order.id} order={order} threadId={threads.find((thread) => thread.product.id === order.product.id)?.id} onChange={reload} />
      ))}
    </ul>
  );
}

function Messages({ from: { data, error, loading, reload } }: { from: Loaded<Thread> }) {
  const { go } = useShared();
  if (loading) return <Loading label={t("activity.loading")} />;
  if (!data) return <ErrorNote message={error ?? ""} onRetry={reload} />;
  if (!data.length) return <NothingYet icon={MessageCircle} title={t("activity.noMessages")} text={t("activity.noMessagesText")} action="compare.browse" view={{ name: "home" }} />;
  return (
    <ul className="space-y-3">
      {data.map((thread) => (
        <li key={thread.id}>
          <button type="button" onClick={() => go({ name: "thread", id: thread.id })} className="panel flex w-full gap-3 p-3 text-left transition-transform duration-150 active:scale-[0.98]">
            <ProductImage product={thread.product} className="size-14 shrink-0 rounded-control" />
            <span className="min-w-0 flex-1">
              <span className="flex justify-between gap-2">
                <span className="truncate font-semibold">{thread.product.name}</span>
                <span className="shrink-0 text-[13px] text-muted">{timeAgo(thread.updatedAt)}</span>
              </span>
              <span className="block truncate text-[15px] text-muted">{thread.messages[0]?.text}</span>
              <span className={`text-[13px] font-medium ${thread.status === "needs_seller" ? "text-gold" : "text-emerald"}`}>
                {thread.shop.name}. {t(WAITING[thread.status])}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Searches() {
  const { searches, openSearch, go } = useShared();
  if (!searches.length) return <NothingYet icon={Sparkles} title={t("activity.noSearches")} text={t("activity.noSearchesText")} action="assistant.new" view={{ name: "assistant" }} />;
  return (
    <ul className="space-y-3">
      {searches.map(({ id, updatedAt, chat }) => (
        <li key={id}>
          <button
            type="button"
            onClick={() => {
              openSearch(id);
              go({ name: "assistant" });
            }}
            className="panel w-full p-4 text-left transition-transform duration-150 active:scale-[0.98]"
          >
            <span className="flex justify-between gap-2">
              <span className="truncate font-semibold">{chat[0].text}</span>
              <span className="shrink-0 text-[13px] text-muted">{timeAgo(updatedAt)}</span>
            </span>
            <span className="line-clamp-2 text-[15px] text-muted">{chat.findLast((entry) => entry.role === "assistant")?.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const TABS: ActivityTab[] = ["searches", "messages", "requests"];

/** Shoppers the server does not know can still see the searches kept on their device. */
export default function Activity({ tab }: { tab?: ActivityTab }) {
  const { canOrder } = useShared();
  return canOrder ? <WithShops tab={tab} /> : <Tabs tab={tab ?? "searches"} messages={<TelegramOnly />} requests={<TelegramOnly />} />;
}

function WithShops({ tab }: { tab?: ActivityTab }) {
  const { searches, replace } = useShared();
  const orders = useLoad(api.orders, "orders", 8000);
  const threads = useLoad(api.threads, "threads", 8000);
  const ready = orders.fresh && threads.fresh;

  // Opens on whatever happened last, so nothing new hides behind another tab.
  const newest = useMemo(() => {
    const latest = (times: (string | undefined)[]) => Math.max(0, ...times.map((time) => Date.parse(time ?? "") || 0));
    const times: Record<ActivityTab, number> = {
      searches: latest([searches[0]?.updatedAt]),
      messages: latest((threads.data ?? []).map((thread) => thread.updatedAt)),
      requests: latest((orders.data ?? []).map((order) => order.createdAt)),
    };
    return TABS.reduce((best, name) => (times[name] > times[best] ? name : best));
  }, [searches, threads.data, orders.data]);
  useEffect(() => {
    if (!tab && ready) replace({ name: "activity", tab: newest });
  }, [tab, ready, newest, replace]);

  return <Tabs tab={tab} counts={{ messages: threads.data?.length, requests: orders.data?.length }} messages={<Messages from={threads} />} requests={<Requests from={orders} threads={threads.data ?? []} />} />;
}

function Tabs({ tab, counts = {}, messages, requests }: { tab?: ActivityTab; counts?: Partial<Record<ActivityTab, number>>; messages: ReactNode; requests: ReactNode }) {
  const { searches, replace } = useShared();
  const all = { searches: searches.length, ...counts };
  return (
    <main className="mx-auto max-w-3xl px-4 pt-4">
      <h1 className="text-2xl font-bold tracking-tight">{t("activity.title")}</h1>
      <Segments items={TABS.map((id) => ({ id, label: t(`activity.${id}`), count: all[id] }))} active={tab} onChange={(name) => replace({ name: "activity", tab: name })} />
      <div className="pt-4">{!tab ? <Loading label={t("activity.loading")} /> : tab === "searches" ? <Searches /> : tab === "messages" ? messages : requests}</div>
    </main>
  );
}
