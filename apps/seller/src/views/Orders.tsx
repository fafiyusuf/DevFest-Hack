import { Alert, App, Button, Input, Modal, Segmented } from "antd";
import { useState } from "react";
import { etb, timeAgo } from "../../../shared/format";
import type { OrderStatus } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type Order } from "../api";
import { useSession } from "../nav";
import { Empty, Loaded, OrderTag, PageHeader, StockTag, Thumb } from "../ui";

type Decision = { order: Order; status: "confirmed" | "rejected" | "cancelled" };

const DIALOG = {
  confirmed: { title: "Confirm this request", button: "Confirm request", hint: "For example: ready for pickup on Friday after 10:00." },
  rejected: { title: "Reject this request", button: "Reject request", hint: "For example: this one was sold this morning." },
  cancelled: { title: "Cancel this confirmed request", button: "Cancel request", hint: "Tell the shopper why." },
};

const TABS: { value: string; label: string; statuses: OrderStatus[] }[] = [
  { value: "open", label: "Waiting", statuses: ["pending", "under_review"] },
  { value: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
  { value: "closed", label: "Closed", statuses: ["rejected", "cancelled"] },
];

export default function Orders() {
  const { message } = App.useApp();
  const { refreshCounts } = useSession();
  const orders = useLoad(api.orders, "orders", 8000);
  const [tab, setTab] = useState("open");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(order: Order, status: Exclude<OrderStatus, "pending">, sellerNote?: string | null) {
    setBusy(true);
    try {
      await api.decide(order.id, status, sellerNote);
      void message.success("The shopper can see the update");
      setDecision(null);
      setNote("");
    } catch (cause) {
      void message.error(errorText(cause));
    }
    setBusy(false);
    void orders.reload();
    refreshCounts();
  }

  return (
    <>
      <PageHeader title="Orders" text="These are requests, not payments. Confirm only what you can supply, then arrange payment with the customer." />
      <Loaded from={orders}>
        {(rows) => {
          const visible = rows.filter((order) => TABS.find((item) => item.value === tab)?.statuses.includes(order.status));
          return (
            <>
              <Segmented
                value={tab}
                onChange={setTab}
                options={TABS.map((item) => ({ value: item.value, label: `${item.label} (${rows.filter((order) => item.statuses.includes(order.status)).length})` }))}
              />
              {!visible.length && <Empty title="Nothing here" text={tab === "open" ? "No request is waiting for you." : "No requests in this list yet."} />}
              <ul className="mt-4 space-y-3">
                {visible.map((order) => (
                  <li key={order.id} className="panel p-4">
                    <div className="flex flex-wrap items-start gap-4">
                      <Thumb product={order.product} className="h-16 w-20" />
                      <div className="min-w-48 flex-1">
                        <p className="font-semibold">{order.product.name}</p>
                        <p>
                          {order.quantity} × {order.priceEtb === null ? "price not recorded" : etb(order.priceEtb)}
                          {order.priceEtb !== null && order.quantity > 1 && <span className="font-semibold"> = {etb(order.priceEtb * order.quantity)}</span>}
                        </p>
                        <p className="text-sm text-muted">
                          {order.shopperName ?? "Shopper"}, {timeAgo(order.createdAt).toLowerCase()}
                        </p>
                      </div>
                      <OrderTag status={order.status} />
                    </div>
                    {order.message && (
                      <p className="mt-3 border-t border-line pt-3">
                        <span className="text-muted">Message: </span>
                        {order.message}
                      </p>
                    )}
                    {order.sellerNote && (
                      <p className="mt-3 border-t border-line pt-3">
                        <span className="text-muted">Your note: </span>
                        {order.sellerNote}
                      </p>
                    )}
                    {tab !== "closed" && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        {tab === "open" ? (
                          <>
                            <Button type="primary" disabled={busy} onClick={() => setDecision({ order, status: "confirmed" })}>
                              Confirm
                            </Button>
                            <Button danger disabled={busy} onClick={() => setDecision({ order, status: "rejected" })}>
                              Reject
                            </Button>
                            {order.status === "pending" && (
                              <Button disabled={busy} onClick={() => decide(order, "under_review")}>
                                Mark under review
                              </Button>
                            )}
                            <span className="ml-auto flex items-center gap-2 text-sm text-muted">
                              Current stock <StockTag available={order.product.available} />
                            </span>
                          </>
                        ) : (
                          <Button danger disabled={busy} onClick={() => setDecision({ order, status: "cancelled" })}>
                            Cancel request
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Loaded>
      <Modal
        open={decision !== null}
        title={decision && DIALOG[decision.status].title}
        okText={decision && DIALOG[decision.status].button}
        cancelText="Go back"
        okButtonProps={{ danger: decision?.status !== "confirmed", loading: busy }}
        onOk={() => decision && decide(decision.order, decision.status, note.trim() || null)}
        onCancel={() => {
          setDecision(null);
          setNote("");
        }}
      >
        {decision && (
          <>
            <p className="mb-3">
              {decision.order.quantity} × {decision.order.product.name} for {decision.order.shopperName ?? "the shopper"}
            </p>
            {decision.status === "confirmed" && decision.order.product.available !== true && (
              <Alert type="warning" showIcon title="You have not marked this product as available." style={{ marginBottom: 12 }} />
            )}
            <label htmlFor="seller-note" className="mb-1.5 block font-medium">
              Note to the shopper <span className="font-normal text-muted">(optional)</span>
            </label>
            <Input.TextArea id="seller-note" rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder={DIALOG[decision.status].hint} />
          </>
        )}
      </Modal>
    </>
  );
}
