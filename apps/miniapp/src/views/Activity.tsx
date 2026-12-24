import { useState } from "react";
import { etb, timeAgo } from "../../../shared/format";
import { api, type Order, type Thread } from "../api";
import { Empty, ErrorNote, Loading, OrderBadge, ProductImage, TelegramOnly } from "../components/ui";
import { useShared } from "../nav";
import { useLoad } from "../../../shared/useLoad";

function OrderRow({ order, onChange }: { order: Order; onChange: () => void }) {
  const { go } = useShared();
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const open = order.status === "pending" || order.status === "under_review";

  async function cancel() {
    setError("");
    try {
      await api.cancelOrder(order.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel");
    }
    setConfirming(false);
    onChange();
  }

  return (
    <li className="py-4">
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
            {order.quantity} × {order.priceEtb === null ? "price not recorded" : etb(order.priceEtb)}
          </p>
        </div>
      </div>
      {order.sellerNote && (
        <p className="mt-2 rounded-control bg-forest-tint px-3 py-2 text-[15px]">
          <span className="font-semibold">From the shop:</span> {order.sellerNote}
        </p>
      )}
      {order.status === "confirmed" && <p className="mt-2 text-sm text-muted">The shop confirmed your request. Arrange payment and pickup with them directly.</p>}
      {open && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className="mt-1 min-h-10 text-sm font-semibold text-clay">
          Cancel request
        </button>
      )}
      {confirming && (
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={cancel} className="btn bg-clay text-surface">
            Yes, cancel it
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="btn-secondary">
            Keep it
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

const WAITING: Record<Thread["status"], string> = { ai: "Answered by the shop's AI agent", needs_seller: "Waiting for the seller", seller: "The seller is replying" };

function Requests() {
  const { data, error, loading, reload } = useLoad(api.orders, "orders", 8000);
  if (loading) return <Loading label="Loading requests" />;
  if (!data) return <ErrorNote message={error ?? ""} onRetry={reload} />;
  if (!data.length) return <Empty title="No requests yet" text="When you request a product, the shop's answer shows up here." />;
  return (
    <ul className="divide-y divide-line">
      {data.map((order) => (
        <OrderRow key={order.id} order={order} onChange={reload} />
      ))}
    </ul>
  );
}

function Messages() {
  const { go } = useShared();
  const { data, error, loading, reload } = useLoad(api.threads, "threads", 8000);
  if (loading) return <Loading label="Loading messages" />;
  if (!data) return <ErrorNote message={error ?? ""} onRetry={reload} />;
  if (!data.length) return <Empty title="No messages yet" text="Open a product and tap “Ask the shop” to start a conversation." />;
  return (
    <ul className="divide-y divide-line">
      {data.map((thread) => (
        <li key={thread.id}>
          <button type="button" onClick={() => go({ name: "thread", id: thread.id })} className="flex w-full gap-3 py-4 text-left">
            <ProductImage product={thread.product} className="size-14 shrink-0 rounded-control" />
            <span className="min-w-0 flex-1">
              <span className="flex justify-between gap-2">
                <span className="truncate font-semibold">{thread.product.name}</span>
                <span className="shrink-0 text-[13px] text-muted">{timeAgo(thread.updatedAt)}</span>
              </span>
              <span className="block truncate text-[15px] text-muted">{thread.messages[0]?.text}</span>
              <span className={`text-[13px] font-medium ${thread.status === "needs_seller" ? "text-gold" : "text-emerald"}`}>
                {thread.shop.name}. {WAITING[thread.status]}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function Activity({ tab = "requests" }: { tab?: "requests" | "messages" }) {
  const { canOrder, replace } = useShared();
  return (
    <main className="px-4 pt-4">
      <h1 className="text-xl font-semibold">Your activity</h1>
      <div className="mt-3 flex gap-6 border-b border-line">
        {(["requests", "messages"] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-current={tab === name ? "page" : undefined}
            onClick={() => replace({ name: "activity", tab: name })}
            className={`-mb-px min-h-11 border-b-2 font-semibold capitalize ${tab === name ? "border-forest text-forest" : "border-transparent text-muted"}`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="pt-2">{!canOrder ? <TelegramOnly /> : tab === "requests" ? <Requests /> : <Messages />}</div>
    </main>
  );
}
