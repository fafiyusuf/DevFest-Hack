import { ChartColumn, Check, ExternalLink, MessageCircle, Package, Plus, ReceiptText, Rss, Settings, Sparkles, Store, Trash2, Unlink } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { etb, longDate, timeAgo } from "../../../shared/format";
import { t, type Language, type TextKey } from "../../../shared/i18n";
import { defaultPayment, orderHandoff, paymentOptions, type HandoffMethod, type PaymentMethod } from "../../../shared/orderHandoff";
import type { SellerOrder } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { merchant, type Account, type ImportCandidate, type Merchant, type SellerProduct } from "../api";
import RemoveProduct from "../components/RemoveProduct";
import { Availability, Empty, ErrorNote, Loading, More, OrderBadge, ProductImage, SampleTag, Segments, Sheet, TelegramOnly, TopBar } from "../components/ui";
import { useShared, type SellTab } from "../nav";
import { askToMessage, openPage, openPost, shareLink } from "../telegram";
import ShopOpening, { loadRibbon } from "./ShopOpening";

type Open = Extract<Merchant, { role: string }>;
type From<T> = ReturnType<typeof useLoad<T>>;

/** Runs one action at a time and keeps its error for the screen. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await action();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("error.generic"));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <span className="mt-1 block font-normal">{children}</span>
    </label>
  );
}

export default function Sell({ tab }: { tab?: SellTab }) {
  const { canOrder } = useShared();
  if (!canOrder) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        <Welcome />
        <TelegramOnly />
      </main>
    );
  }
  return <Seller tab={tab} />;
}

function Welcome() {
  return (
    <div className="relative overflow-hidden rounded-card bg-forest-deep p-5 text-ivory">
      <div aria-hidden="true" className="weave animate-weave absolute inset-0 opacity-20 [mask-image:linear-gradient(230deg,black,transparent_60%)]" />
      <div className="relative">
        <Store size={28} className="text-saffron" />
        <h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight">{t("sell.title")}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-pretty">{t("sell.intro")}</p>
      </div>
    </div>
  );
}

function Seller({ tab }: { tab?: SellTab }) {
  const me = useLoad(merchant.me, "merchant", 10_000);
  const [opened, setOpened] = useState("");
  const joining = me.data?.shop === null;
  // Fetched while the form is filled in, so the opening starts at once.
  useEffect(() => {
    if (joining) void loadRibbon().catch(() => {});
  }, [joining]);
  if (opened) return <ShopOpening shopName={opened} onDone={() => setOpened("")} />;
  if (me.loading) return <Loading label={t("activity.loading")} />;
  if (!me.data) {
    return (
      <div className="p-4">
        <ErrorNote message={me.error ?? ""} onRetry={me.reload} />
      </div>
    );
  }
  if (me.data.shop) return <Hub me={me.data} tab={tab ?? "products"} onChange={me.reload} />;
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4 pb-6">
      <Welcome />
      <ShopForm
        me={me.data}
        onSaved={(name) => {
          setOpened(name);
          void me.reload();
        }}
      />
    </main>
  );
}

const POLICIES: { name: "deliveryPolicy" | "paymentPolicy" | "returnPolicy"; label: TextKey; hint: TextKey }[] = [
  { name: "deliveryPolicy", label: "s.set.delivery", hint: "s.set.deliveryHint" },
  { name: "paymentPolicy", label: "s.set.payment", hint: "s.set.paymentHint" },
  { name: "returnPolicy", label: "s.set.returns", hint: "s.set.returnsHint" },
];

const accountFrom = (form: FormData): Account => ({ email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? "") });

function AccountFields({ email }: { email?: string | null }) {
  return (
    <fieldset className="space-y-4">
      <legend className="font-semibold">{t("sell.account")}</legend>
      <p id="account-hint" className="-mt-3 text-[13px] text-muted">
        {t("sell.accountHint")}
      </p>
      <Labelled label={t("s.login.email")}>
        <input name="email" type="email" required maxLength={200} defaultValue={email ?? ""} autoComplete="username" autoCapitalize="none" className="field" />
      </Labelled>
      <Labelled label={t("s.login.password")}>
        <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" aria-describedby="account-hint" className="field" />
      </Labelled>
    </fieldset>
  );
}

function AccountForm({ email }: { email: string | null }) {
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setSaved(false);
        if (!(await run(() => merchant.saveAccount(accountFrom(new FormData(form)))))) return;
        setSaved(true);
        (form.elements.namedItem("password") as HTMLInputElement).value = "";
      }}
      className="mt-8 space-y-4 border-t border-line pt-6"
    >
      <AccountFields email={email} />
      {error && <ErrorNote message={error} />}
      {saved && (
        <p role="status" className="text-sm font-medium text-emerald">
          {t("sell.accountSaved")}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-secondary w-full">
        {t("sell.accountSave")}
      </button>
    </form>
  );
}

function DashboardLink() {
  const { busy, error, run } = useAction();
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(async () => openPage((await merchant.dashboardLink()).url))}
        className="panel mt-3 flex w-full items-center gap-3 p-3 text-left transition-transform duration-150 active:scale-[0.98]"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-forest-tint text-forest">
          <ChartColumn size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-semibold">{t("sell.dashboard")}</span>
          <span className="block text-[13px] text-muted">{t("sell.dashboardText")}</span>
        </span>
        <ExternalLink size={18} className="shrink-0 text-muted" />
      </button>
      {error && (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      )}
    </>
  );
}

/** The free trial. There is no payment anywhere in the app. */
function ProCard({ shop, onChange }: { shop: Open["shop"]; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const active = shop.proUntil !== null && new Date(shop.proUntil) > new Date();
  const status = shop.proUntil ? t(active ? "pro.active" : "pro.ended", { date: longDate(shop.proUntil) }) : t("pro.text");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="panel mt-3 flex w-full items-center gap-3 p-3 text-left transition-transform duration-150 active:scale-[0.98]">
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-saffron text-ink">
          <Sparkles size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-semibold">{t("pro.title")}</span>
          <span className="block text-[13px] text-muted">{status}</span>
        </span>
      </button>
      {open && (
        <Sheet title={t("pro.title")} text={status} onClose={() => setOpen(false)}>
          <ul className="mt-4 space-y-3">
            {(["pro.benefit1", "pro.benefit2", "pro.fair"] as const).map((key) => (
              <li key={key} className="flex gap-2.5">
                <Check size={18} className="mt-0.5 shrink-0 text-emerald" /> {t(key)}
              </li>
            ))}
          </ul>
          {error && (
            <div className="mt-4">
              <ErrorNote message={error} />
            </div>
          )}
          {!shop.proUntil && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (await run(merchant.startPro)) onChange();
                }}
                className="btn-primary mt-5 w-full"
              >
                {t("pro.start")}
              </button>
              <p className="mt-2 text-center text-[13px] text-muted">{t("pro.free")}</p>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}

function ShopForm({ me, onSaved }: { me: Merchant; onSaved: (shopName: string) => void }) {
  const { busy, error, run } = useAction();
  const { shop } = me;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || null;
    const values = {
      name: text("name") ?? "",
      location: text("location"),
      openingHours: text("openingHours"),
      deliveryPolicy: text("deliveryPolicy"),
      paymentPolicy: text("paymentPolicy"),
      returnPolicy: text("returnPolicy"),
    };
    const account = accountFrom(form);
    const saved = await run(async () => {
      if (shop) return merchant.saveShop({ ...shop, ...values });
      // The bot sends requests and questions to this account.
      await askToMessage();
      await merchant.openShop({ ...values, account, phone: null, ownerLanguage: document.documentElement.lang as Language });
    });
    if (saved) onSaved(values.name);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Labelled label={t("s.set.name")}>
        <input name="name" required minLength={2} maxLength={80} defaultValue={shop?.name} className="field" />
      </Labelled>
      <Labelled label={t("s.set.location")}>
        <input name="location" maxLength={160} defaultValue={shop?.location ?? ""} className="field" />
      </Labelled>
      {!shop && <AccountFields />}
      <More open={Boolean(shop)} label={[t("s.set.hours"), t("s.set.delivery"), t("s.set.payment")].join(" · ")}>
       <div className="space-y-4 pt-1">
        <p className="text-sm text-muted">{t("sell.policies")}</p>
        <Labelled label={t("s.set.hours")}>
          <input name="openingHours" maxLength={160} defaultValue={shop?.openingHours ?? ""} className="field" />
        </Labelled>
        {POLICIES.map(({ name, label, hint }) => (
          <Labelled key={name} label={t(label)}>
            <textarea name={name} rows={2} maxLength={600} defaultValue={shop?.[name] ?? ""} placeholder={t(hint)} className="field" />
          </Labelled>
        ))}
       </div>
      </More>
      {error && <ErrorNote message={error} />}
      <button type="submit" disabled={busy} className="btn-primary w-full">
        {t(shop ? "s.set.save" : "sell.open")}
      </button>
    </form>
  );
}

export function SellShop() {
  const { back, go } = useShared();
  const me = useLoad(merchant.me, "merchant");
  return (
    <>
      <TopBar title={t("s.nav.settings")} />
      <main className="mx-auto max-w-2xl p-4">
        {!me.fresh && <Loading label={t("activity.loading")} />}
        {me.error && <ErrorNote message={me.error} onRetry={me.reload} />}
        {me.fresh && me.data?.shop && (
          <>
            {me.data.role === "owner" && (
              <div className="mb-5">
                {me.data.channel ? (
                  <ConnectedChannel channel={me.data.channel} text={`@${me.data.channel.username}`} owner onChange={() => void me.reload()} />
                ) : (
                  <button type="button" onClick={() => go({ name: "sell", tab: "channel" })} className="btn-secondary w-full">
                    <Rss size={18} className="shrink-0" /> {t("sell.connectNow")}
                  </button>
                )}
              </div>
            )}
            <ShopForm me={me.data} onSaved={back} />
            {me.data.role === "owner" && <AccountForm email={me.data.email} />}
          </>
        )}
      </main>
    </>
  );
}

const TABS: { tab: SellTab; label: TextKey }[] = [
  { tab: "products", label: "s.nav.products" },
  { tab: "orders", label: "sell.requests" },
  { tab: "questions", label: "sell.questions" },
  { tab: "channel", label: "sell.channel" },
];

function Hub({ me, tab, onChange }: { me: Open; tab: SellTab; onChange: () => void }) {
  const { go, replace } = useShared();
  const products = useLoad(merchant.products, "seller-products", 10_000);
  const orders = useLoad(merchant.orders, "seller-orders", 8000);
  const threads = useLoad(merchant.threads, "seller-threads", 8000);
  // Only what waits for the seller is counted.
  const waiting: Partial<Record<SellTab, number>> = {
    orders: orders.data?.filter((order) => order.status === "pending" || order.status === "under_review").length,
    questions: threads.data?.filter((thread) => thread.status === "needs_seller").length,
    channel: me.imports,
  };

  return (
    <main className="mx-auto max-w-4xl px-4 pt-4 pb-6">
      <div className="flex items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-2xl font-bold tracking-tight">{me.shop.name}</h1>
        {me.shop.isSample && <SampleTag />}
        {me.role === "owner" && (
          <button type="button" aria-label={t("s.nav.settings")} onClick={() => go({ name: "sellShop" })} className="grid size-11 place-items-center">
            <Settings size={20} />
          </button>
        )}
      </div>
      {me.role === "owner" && <DashboardLink />}
      {me.role === "owner" && <ProCard shop={me.shop} onChange={onChange} />}
      <Segments items={TABS.map(({ tab: id, label }) => ({ id, label: t(label), count: waiting[id] }))} active={tab} onChange={(name) => replace({ name: "sell", tab: name })} />
      <div className="pt-4">
        {tab === "products" && <Products from={products} me={me} />}
        {tab === "orders" && <Orders from={orders} />}
        {tab === "questions" && <Questions from={threads} />}
        {tab === "channel" && <Channel me={me} products={products.data ?? []} onChange={onChange} />}
      </div>
    </main>
  );
}

function Loaded<T>({ from, children }: { from: From<T>; children: (data: T) => ReactNode }) {
  if (from.loading) return <Loading label={t("activity.loading")} />;
  if (from.data === undefined) return <ErrorNote message={from.error ?? ""} onRetry={from.reload} />;
  return children(from.data);
}

function Products({ from, me }: { from: From<SellerProduct[]>; me: Open }) {
  const { go } = useShared();
  const { busy, error, run } = useAction();
  const [removing, setRemoving] = useState<SellerProduct | null>(null);
  const add = (
    <button type="button" onClick={() => go({ name: "sellProduct" })} className="btn-primary w-full">
      <Plus size={18} /> {t("s.prod.add")}
    </button>
  );
  return (
    <Loaded from={from}>
      {(rows) =>
        !rows.length ? (
          <Empty icon={Package} title={t("s.prod.none")} text={t("sell.first")}>
            {add}
          </Empty>
        ) : (
          <>
            {add}
            {error && (
              <div className="mt-3">
                <ErrorNote message={error} />
              </div>
            )}
            <ul className="mt-4 space-y-3">
              {rows.map((product) => (
                <li key={product.id} className="panel p-3">
                  <div className="flex items-start">
                    <button type="button" onClick={() => go({ name: "sellProduct", product })} className="flex min-w-0 flex-1 gap-3 text-left">
                      <ProductImage product={product} className="size-16 shrink-0 rounded-control" />
                      <span className="min-w-0 flex-1">
                        <span className="block leading-snug font-semibold">{product.name}</span>
                        <span className="block font-semibold text-forest">{etb(product.priceEtb)}</span>
                        {product.minPriceEtb && <span className="block text-[13px] text-muted">{t("s.prod.bargainsTo", { price: etb(product.minPriceEtb) })}</span>}
                        <span className="flex flex-wrap gap-x-3">
                          {product.available === null ? <span className="text-[13px] font-medium text-gold">{t("s.stock.unknown")}</span> : <Availability available={product.available} />}
                          {product.confirmedAt && <span className="text-[13px] text-muted">{t("product.confirmed", { when: timeAgo(product.confirmedAt) })}</span>}
                        </span>
                      </span>
                    </button>
                    <button type="button" onClick={() => setRemoving(product)} aria-label={t("s.prod.deleteName", { name: product.name })} className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-full text-clay">
                      <Trash2 size={20} />
                    </button>
                  </div>
                  <div className="mt-3 flex gap-2 *:min-w-0 *:flex-1 *:px-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run(async () => void (await merchant.confirmProduct(product.id), await from.reload()))}
                      className="btn-secondary"
                    >
                      {t("sell.stillRight")}
                    </button>
                    {me.botUsername && (
                      <button
                        type="button"
                        onClick={() => shareLink(`https://t.me/${me.botUsername}?start=p_${product.id}`, `${product.name}, ${etb(product.priceEtb)}`)}
                        className="btn-secondary"
                      >
                        {t("sell.share")}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {removing && (
              <RemoveProduct
                product={removing}
                onClose={() => setRemoving(null)}
                onRemoved={() => {
                  setRemoving(null);
                  void from.reload();
                }}
              />
            )}
          </>
        )
      }
    </Loaded>
  );
}

const DECISIONS = {
  confirmed: { title: "s.ord.acceptTitle", hint: "s.ord.acceptHint", button: "bot.accept" },
  rejected: { title: "s.ord.rejectTitle", hint: "s.ord.rejectHint", button: "bot.reject" },
  cancelled: { title: "s.ord.cancelTitle", hint: "s.ord.cancelHint", button: "activity.cancelYes" },
  handoff: { title: "s.ord.editSteps", hint: "s.ord.detailsHint", button: "s.ord.saveSteps" },
} as const;

function OrderRow({ order, onChange }: { order: SellerOrder; onChange: () => Promise<void> }) {
  const [decision, setDecision] = useState<keyof typeof DECISIONS | null>(null);
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<HandoffMethod>("pickup");
  const [payment, setPayment] = useState<PaymentMethod>("cashPickup");
  const [details, setDetails] = useState("");
  const { busy, error, run } = useAction();
  const open = order.status === "pending" || order.status === "under_review";

  const handoff = () => orderHandoff(method, payment, details);

  async function decide(status: keyof typeof DECISIONS) {
    if (await run(() => status === "handoff" ? merchant.updateHandoff(order.id, handoff()) : merchant.decide(order.id, status, status === "confirmed" ? handoff() : note.trim() || null))) {
      setDecision(null);
      setNote("");
      setDetails("");
    }
    // Also after a failure: the shopper may have cancelled in the meantime.
    void onChange();
  }

  return (
    <li className="panel p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="leading-snug font-semibold">
          {order.quantity} × {order.product.name}
        </p>
        <OrderBadge status={order.status} />
      </div>
      <p className="text-sm text-muted">
        {order.shopperName ?? t("s.shopper")}, {timeAgo(order.createdAt).toLowerCase()}
      </p>
      <p>{order.priceEtb === null ? t("activity.noPrice") : etb(order.priceEtb * order.quantity)}</p>
      {order.listedPriceEtb !== null && <p className="text-sm font-medium text-emerald">{t("s.ord.negotiated", { price: etb(order.listedPriceEtb) })}</p>}
      {order.message && <p className="mt-2 rounded-control bg-forest-tint px-3 py-2 text-[15px]">“{order.message}”</p>}
      {order.sellerNote && (
        <p className="mt-2 text-sm text-muted">
          {t("s.ord.yourNote")} {order.sellerNote}
        </p>
      )}
      {!decision && open && (
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setDecision("confirmed")} className="btn-primary flex-1">
            {t("bot.accept")}
          </button>
          <button type="button" onClick={() => setDecision("rejected")} className="btn-secondary flex-1">
            {t("bot.reject")}
          </button>
        </div>
      )}
      {!decision && order.status === "confirmed" && (
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" onClick={() => setDecision("handoff")} className="min-h-10 text-sm font-semibold text-forest">
            {t(order.sellerNote ? "s.ord.editSteps" : "s.ord.addSteps")}
          </button>
          <button type="button" onClick={() => setDecision("cancelled")} className="min-h-10 text-sm font-semibold text-clay">
            {t("activity.cancel")}
          </button>
        </div>
      )}
      {decision && (
        <div className="mt-3 space-y-2 rounded-control bg-ivory p-3">
          <p className="font-semibold">{t(DECISIONS[decision].title)}</p>
          {decision === "confirmed" && order.product.available !== true && <p className="text-sm text-gold">{t("s.ord.notAvailable")}</p>}
          {decision === "confirmed" || decision === "handoff" ? (
            <>
              <Labelled label={t("s.ord.method")}>
                <select className="field" value={method} onChange={(event) => { const next = event.target.value as HandoffMethod; setMethod(next); setPayment(defaultPayment(next)); }}>
                  <option value="pickup">{t("s.ord.pickup")}</option>
                  <option value="delivery">{t("s.ord.delivery")}</option>
                </select>
              </Labelled>
              <Labelled label={t("s.ord.payment")}>
                <select className="field" value={payment} onChange={(event) => setPayment(event.target.value as typeof payment)}>
                  {paymentOptions(method).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </Labelled>
              <Labelled label={t("s.ord.details")}>
                <textarea rows={3} maxLength={350} value={details} onChange={(event) => setDetails(event.target.value)} placeholder={t("s.ord.detailsHint")} className="field" />
              </Labelled>
            </>
          ) : (
            <Labelled label={t("s.ord.note")}>
              <textarea rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder={t(DECISIONS[decision].hint)} className="field" />
            </Labelled>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={busy || ((decision === "confirmed" || decision === "handoff") && details.trim().length < 10)} onClick={() => void decide(decision)} className="btn-primary flex-1">
              {t(DECISIONS[decision].button)}
            </button>
            <button type="button" onClick={() => setDecision(null)} className="btn-secondary flex-1">
              {t("s.goBack")}
            </button>
          </div>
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

function Orders({ from }: { from: From<SellerOrder[]> }) {
  return (
    <Loaded from={from}>
      {(rows) =>
        !rows.length ? (
          <Empty icon={ReceiptText} title={t("activity.noRequests")} text={t("s.over.noneText")} />
        ) : (
          <>
            <p className="text-sm text-muted">{t("s.ord.text")}</p>
            <ul className="mt-3 space-y-3">
              {rows.map((order) => (
                <OrderRow key={order.id} order={order} onChange={from.reload} />
              ))}
            </ul>
          </>
        )
      }
    </Loaded>
  );
}

function Questions({ from }: { from: From<Awaited<ReturnType<typeof merchant.threads>>> }) {
  const { go } = useShared();
  return (
    <Loaded from={from}>
      {(rows) =>
        !rows.length ? (
          <Empty icon={MessageCircle} title={t("s.enq.none")} text={t("s.enq.noneText")} />
        ) : (
          <ul className="mt-3 space-y-3">
            {rows.map((thread) => (
              <li key={thread.id}>
                <button type="button" onClick={() => go({ name: "sellThread", id: thread.id })} className="panel w-full p-4 text-left transition-transform duration-150 active:scale-[0.98]">
                  <span className="flex justify-between gap-2">
                    <span className="truncate font-semibold">{thread.shopperName ?? t("s.shopper")}</span>
                    <span className="shrink-0 text-[13px] text-muted">{timeAgo(thread.updatedAt)}</span>
                  </span>
                  <span className="block truncate text-sm text-muted">{thread.product.name}</span>
                  <span className="block truncate">{thread.messages.findLast((message) => message.role === "shopper")?.text}</span>
                  <span className={`text-[13px] font-medium ${thread.status === "needs_seller" ? "text-gold" : "text-emerald"}`}>
                    {t(thread.status === "needs_seller" ? "s.thread.needs" : thread.status === "seller" ? "s.thread.you" : "s.thread.ai")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

/** The connected channel, with the way out of it. On the Channel tab and in Shop Settings. */
function ConnectedChannel({ channel, text, owner, onChange }: { channel: NonNullable<Open["channel"]>; text: string; owner: boolean; onChange: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <>
      <section className="panel p-4">
        <h2 className="font-semibold break-words">{channel.title}</h2>
        <p className="mt-1 text-[15px] leading-relaxed text-muted">{text}</p>
        {owner && (
          <button type="button" onClick={() => setLeaving(true)} className="btn-secondary mt-3 w-full text-clay">
            <Unlink size={16} className="shrink-0" /> {t("sell.disconnect")}
          </button>
        )}
      </section>
      {leaving && (
        <Sheet title={t("sell.disconnectTitle", { name: channel.username })} onClose={() => setLeaving(false)}>
          <p className="mt-3">{t("sell.disconnectText")}</p>
          {error && (
            <div className="mt-3">
              <ErrorNote message={error} />
            </div>
          )}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!(await run(merchant.disconnectChannel))) return;
                setLeaving(false);
                onChange();
              }}
              className="btn flex-1 bg-clay text-surface"
            >
              {t("sell.disconnect")}
            </button>
            <button type="button" onClick={() => setLeaving(false)} className="btn-secondary flex-1">
              {t("s.goBack")}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Channel({ me, products, onChange }: { me: Open; products: SellerProduct[]; onChange: () => void }) {
  const [username, setUsername] = useState("");
  const { busy, error, run } = useAction();
  const owner = me.role === "owner";

  if (!me.channel) {
    return (
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (await run(() => merchant.connectChannel(username))) onChange();
        }}
        className="space-y-4"
      >
        <p className="leading-relaxed">{t("sell.channelIntro")}</p>
        {owner ? (
          <>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                {t("sell.channelStep1", { bot: me.botUsername ? `@${me.botUsername}` : "Gebeya Mini App" })}
                {me.botUsername && (
                  <>
                    {/* Telegram's list of possible administrators shows only subscribers, so sellers could not find the bot. */}
                    <button type="button" onClick={() => openPost(`https://t.me/${me.botUsername}?startchannel&admin=manage_chat`)} className="btn-secondary mt-2 w-full">
                      <Plus size={18} className="shrink-0" /> {t("sell.addBot")}
                    </button>
                    <span className="mt-2 block text-[13px] text-muted">{t("sell.addBotByHand", { bot: `@${me.botUsername}` })}</span>
                  </>
                )}
              </li>
              <li>{t("sell.channelStep2")}</li>
            </ol>
            <Labelled label={t("sell.channelField")}>
              <input required value={username} onChange={(event) => setUsername(event.target.value)} maxLength={80} placeholder="@myshop" autoCapitalize="none" autoCorrect="off" className="field" />
            </Labelled>
            {error && <ErrorNote message={error} />}
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {t("sell.connect")}
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">{t("sell.ownerOnly")}</p>
        )}
      </form>
    );
  }
  return (
    <>
      <ConnectedChannel channel={me.channel} text={t("sell.connected", { name: me.channel.username })} owner={owner} onChange={onChange} />
      {owner && me.botUsername && (
        <section className="panel mt-3 p-4">
          <h2 className="font-semibold">{t("sell.older")}</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-muted">{t("sell.olderText", { bot: `@${me.botUsername}` })}</p>
          <button type="button" onClick={() => openPost(`https://t.me/${me.channel!.username}`)} className="btn-secondary mt-3 w-full">
            {t("sell.openChannel")} <ExternalLink size={16} className="shrink-0" />
          </button>
        </section>
      )}
      <Imports products={products} onChange={onChange} />
    </>
  );
}

function Imports({ products, onChange }: { products: SellerProduct[]; onChange: () => void }) {
  const { go } = useShared();
  const posts = useLoad(merchant.imports, "imports", 8000);
  const { busy, error, run } = useAction();
  const listed = (post: ImportCandidate) => products.find((product) => product.id === post.productId);
  return (
    <Loaded from={posts}>
      {(rows) =>
        !rows.length ? (
          <Empty icon={Rss} title={t("sell.noPosts")} text={t("sell.noPostsText")} />
        ) : (
          <ul className="mt-3 space-y-3">
            {rows.map((post) => {
              const product = listed(post);
              return (
                <li key={post.id} className="panel space-y-2 p-4">
                  <p className="flex justify-between gap-2 text-[13px] text-muted">
                    <span className={post.status === "changed" ? "font-semibold text-gold" : ""}>{post.status === "changed" ? t("sell.changed") : timeAgo(post.observedAt)}</span>
                    <a href={post.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-forest underline underline-offset-2">
                      {t("price.source")}
                    </a>
                  </p>
                  <p className="line-clamp-4 whitespace-pre-wrap">{post.text}</p>
                  <p className="font-semibold">
                    {post.fields.name ?? t("common.notListed")}, {post.fields.priceEtb ? etb(post.fields.priceEtb) : t("activity.noPrice")}
                  </p>
                  {product && <p className="text-sm text-muted">{t("sell.listedNow", { price: etb(product.priceEtb) })}</p>}
                  {post.alreadyListed && <p className="text-sm text-gold">{t("sell.already", { name: post.alreadyListed.name, price: etb(post.alreadyListed.priceEtb) })}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => go({ name: "sellProduct", post, product })} className="btn-primary flex-1">
                      {t("sell.review")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await run(() => merchant.dismissImport(post.id));
                        void posts.reload();
                        onChange();
                      }}
                      className="btn-secondary"
                    >
                      {t("sell.dismiss")}
                    </button>
                  </div>
                </li>
              );
            })}
            {error && (
              <li className="py-3">
                <ErrorNote message={error} />
              </li>
            )}
          </ul>
        )
      }
    </Loaded>
  );
}
