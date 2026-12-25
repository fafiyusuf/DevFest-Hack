import { Alert, App, Button, Input, Modal, Segmented } from "antd";
import { useState } from "react";
import { etb, timeAgo } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import type { OrderStatus } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type Order } from "../api";
import { useSession } from "../nav";
import { Empty, Loaded, OrderTag, PageHeader, StockTag, Thumb } from "../ui";

type Decision = { order: Order; status: "confirmed" | "rejected" | "cancelled" };

const DIALOG: Record<Decision["status"], { title: TextKey; button: TextKey; hint: TextKey }> = {
  confirmed: { title: "s.ord.acceptTitle", button: "bot.accept", hint: "s.ord.acceptHint" },
  rejected: { title: "s.ord.rejectTitle", button: "bot.reject", hint: "s.ord.rejectHint" },
  cancelled: { title: "s.ord.cancelTitle", button: "activity.cancel", hint: "s.ord.cancelHint" },
};

const TABS: { value: string; label: TextKey; statuses: OrderStatus[] }[] = [
  { value: "open", label: "s.ord.waiting", statuses: ["pending", "under_review"] },
  { value: "confirmed", label: "s.ord.accepted", statuses: ["confirmed"] },
  { value: "closed", label: "s.ord.closed", statuses: ["rejected", "cancelled"] },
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
      void message.success(t("s.ord.updated"));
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
      <PageHeader title={t("s.nav.orders")} text={t("s.ord.text")} />
      <Loaded from={orders}>
        {(rows) => {
          const visible = rows.filter((order) => TABS.find((item) => item.value === tab)?.statuses.includes(order.status));
          return (
            <>
              <Segmented
                value={tab}
                onChange={setTab}
                options={TABS.map((item) => ({ value: item.value, label: `${t(item.label)} (${rows.filter((order) => item.statuses.includes(order.status)).length})` }))}
              />
              {!visible.length && <Empty title={t("s.ord.nothing")} text={t(tab === "open" ? "s.ord.nothingOpen" : "s.ord.nothingList")} />}
              <ul className="mt-4 space-y-3">
                {visible.map((order) => (
                  <li key={order.id} className="panel p-4">
                    <div className="flex flex-wrap items-start gap-4">
                      <Thumb product={order.product} className="h-16 w-20" />
                      <div className="min-w-48 flex-1">
                        <p className="font-semibold">{order.product.name}</p>
                        <p>
                          {order.quantity} × {order.priceEtb === null ? t("activity.noPrice") : etb(order.priceEtb)}
                          {order.priceEtb !== null && order.quantity > 1 && <span className="font-semibold"> = {etb(order.priceEtb * order.quantity)}</span>}
                        </p>
                        {order.listedPriceEtb !== null && <p className="text-sm font-medium text-emerald">{t("s.ord.negotiated", { price: etb(order.listedPriceEtb) })}</p>}
                        <p className="text-sm text-muted">
                          {order.shopperName ?? t("s.shopper")}, {timeAgo(order.createdAt).toLowerCase()}
                        </p>
                      </div>
                      <OrderTag status={order.status} />
                    </div>
                    {order.message && (
                      <p className="mt-3 border-t border-line pt-3">
                        <span className="text-muted">{t("s.ord.message")} </span>
                        {order.message}
                      </p>
                    )}
                    {order.sellerNote && (
                      <p className="mt-3 border-t border-line pt-3">
                        <span className="text-muted">{t("s.ord.yourNote")} </span>
                        {order.sellerNote}
                      </p>
                    )}
                    {tab !== "closed" && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        {tab === "open" ? (
                          <>
                            <Button type="primary" disabled={busy} onClick={() => setDecision({ order, status: "confirmed" })}>
                              {t("bot.accept")}
                            </Button>
                            <Button danger disabled={busy} onClick={() => setDecision({ order, status: "rejected" })}>
                              {t("bot.reject")}
                            </Button>
                            {order.status === "pending" && (
                              <Button disabled={busy} onClick={() => decide(order, "under_review")}>
                                {t("s.ord.review")}
                              </Button>
                            )}
                            <span className="ml-auto flex items-center gap-2 text-sm text-muted">
                              {t("s.ord.stock")} <StockTag available={order.product.available} />
                            </span>
                          </>
                        ) : (
                          <Button danger disabled={busy} onClick={() => setDecision({ order, status: "cancelled" })}>
                            {t("activity.cancel")}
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
        title={decision && t(DIALOG[decision.status].title)}
        okText={decision && t(DIALOG[decision.status].button)}
        cancelText={t("s.goBack")}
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
              {decision.order.quantity} × {decision.order.product.name}, {decision.order.shopperName ?? t("s.shopper")}
            </p>
            {decision.status === "confirmed" && decision.order.product.available !== true && (
              <Alert type="warning" showIcon title={t("s.ord.notAvailable")} style={{ marginBottom: 12 }} />
            )}
            <label htmlFor="seller-note" className="mb-1.5 block font-medium">
              {t("s.ord.note")}
            </label>
            <Input.TextArea id="seller-note" rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder={t(DIALOG[decision.status].hint)} />
          </>
        )}
      </Modal>
    </>
  );
}
