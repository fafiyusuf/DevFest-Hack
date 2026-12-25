import { Alert, App, Button, Input, Modal, Segmented, Select } from "antd";
import { useState } from "react";
import { etb, timeAgo } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import { defaultPayment, orderHandoff, paymentOptions, type HandoffMethod, type PaymentMethod } from "../../../shared/orderHandoff";
import type { OrderStatus } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type Order } from "../api";
import { useSession } from "../nav";
import { Empty, Loaded, OrderTag, PageHeader, StockTag, Thumb } from "../ui";

type Decision = { order: Order; status: "confirmed" | "rejected" | "cancelled" | "handoff" };

const DIALOG: Record<Decision["status"], { title: TextKey; button: TextKey; hint: TextKey }> = {
  confirmed: { title: "s.ord.acceptTitle", button: "bot.accept", hint: "s.ord.acceptHint" },
  rejected: { title: "s.ord.rejectTitle", button: "bot.reject", hint: "s.ord.rejectHint" },
  cancelled: { title: "s.ord.cancelTitle", button: "activity.cancel", hint: "s.ord.cancelHint" },
  handoff: { title: "s.ord.editSteps", button: "s.ord.saveSteps", hint: "s.ord.detailsHint" },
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
  const [method, setMethod] = useState<HandoffMethod>("pickup");
  const [payment, setPayment] = useState<PaymentMethod>("cashPickup");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const handoff = () => orderHandoff(method, payment, details);

  async function decide(order: Order, status: Decision["status"] | "under_review", sellerNote?: string | null) {
    setBusy(true);
    try {
      if (status === "handoff") await api.updateHandoff(order.id, handoff());
      else await api.decide(order.id, status, status === "confirmed" ? handoff() : sellerNote);
      void message.success(t("s.ord.updated"));
      setDecision(null);
      setNote("");
      setDetails("");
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
                          <>
                            <Button disabled={busy} onClick={() => setDecision({ order, status: "handoff" })}>
                              {t(order.sellerNote ? "s.ord.editSteps" : "s.ord.addSteps")}
                            </Button>
                            <Button danger disabled={busy} onClick={() => setDecision({ order, status: "cancelled" })}>
                              {t("activity.cancel")}
                            </Button>
                          </>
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
        okButtonProps={{ danger: decision?.status === "rejected" || decision?.status === "cancelled", loading: busy, disabled: (decision?.status === "confirmed" || decision?.status === "handoff") && details.trim().length < 10 }}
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
            {decision.status === "confirmed" || decision.status === "handoff" ? (
              <div className="space-y-3">
                <label className="block font-medium">{t("s.ord.method")}
                  <Select className="mt-1 w-full" value={method} onChange={(value) => { setMethod(value); setPayment(defaultPayment(value)); }} options={[{ value: "pickup", label: t("s.ord.pickup") }, { value: "delivery", label: t("s.ord.delivery") }]} />
                </label>
                <label className="block font-medium">{t("s.ord.payment")}
                  <Select className="mt-1 w-full" value={payment} onChange={setPayment} options={paymentOptions(method)} />
                </label>
                <label htmlFor="handoff-details" className="block font-medium">{t("s.ord.details")}</label>
                <Input.TextArea id="handoff-details" rows={3} maxLength={350} value={details} onChange={(event) => setDetails(event.target.value)} placeholder={t("s.ord.detailsHint")} />
              </div>
            ) : (
              <>
                <label htmlFor="seller-note" className="mb-1.5 block font-medium">{t("s.ord.note")}</label>
                <Input.TextArea id="seller-note" rows={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder={t(DIALOG[decision.status].hint)} />
              </>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
