import { ArrowRight } from "lucide-react";
import { etb, timeAgo } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import { useLoad } from "../../../shared/useLoad";
import { api, type Order, type Stats, type Thread } from "../api";
import { href, useSession, type Page } from "../nav";
import { Empty, Loaded, OrderTag, PageHeader, ThreadTag, Thumb } from "../ui";

function Todo({ page, count, label }: { page: Page; count: number; label: string }) {
  if (!count) return null;
  return (
    <li>
      <a href={href(page)} className="flex min-h-13 items-center gap-3 px-4 hover:bg-ivory">
        <span className="min-w-7 text-xl font-bold text-forest">{count}</span>
        <span className="flex-1">{label}</span>
        <ArrowRight size={18} className="text-muted" />
      </a>
    </li>
  );
}

type Event = { key: string; time: string; link: string; product: Order["product"] | Thread["product"]; text: string; tag: React.ReactNode };

function recentActivity(orders: Order[], threads: Thread[]): Event[] {
  return [
    ...orders.map((order) => ({
      key: order.id,
      time: order.createdAt,
      link: href("orders"),
      product: order.product,
      text: `${t("s.over.requested", { name: order.shopperName ?? t("s.shopper"), n: order.quantity })}${order.priceEtb === null ? "" : ` × ${etb(order.priceEtb)}`}`,
      tag: <OrderTag status={order.status} />,
    })),
    ...threads.map((thread) => ({
      key: thread.id,
      time: thread.updatedAt,
      link: href("enquiries", thread.id),
      product: thread.product,
      text: `${thread.shopperName ?? t("s.shopper")}: ${thread.messages.findLast((message) => message.role === "shopper")?.text ?? ""}`,
      tag: <ThreadTag status={thread.status} />,
    })),
  ]
    .sort((a, b) => b.time.localeCompare(a.time))
    .slice(0, 6);
}

function Figure({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="px-5 py-4">
      <dt className="text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value.toLocaleString("en-US")}</dd>
      {note && <dd className="text-sm text-muted">{note}</dd>}
    </div>
  );
}

/** Real searches that found nothing good. Hidden until there is something to show. */
function Demand() {
  const { data } = useLoad(api.demand, "demand");
  if (!data) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{t("s.demand.title")}</h2>
      <p className="text-muted">{t("s.demand.text")}</p>
      {data.length ? (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {data.map((row) => (
            <li key={row.wanted} className="flex justify-between gap-3 py-2.5">
              <span className="font-semibold">{row.wanted}</span>
              <span className="text-muted">{t("s.demand.count", { n: row.searches })}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2">{t("s.demand.none")}</p>
      )}
    </section>
  );
}

export default function Overview({ stats }: { stats: { data?: Stats; error?: string; reload: () => void } }) {
  const { shop } = useSession();
  const orders = useLoad(api.orders, "orders", 10_000);
  const threads = useLoad(api.threads, "threads", 10_000);
  return (
    <>
      <PageHeader title={shop.name} text={t("s.over.text")} />
      <Loaded from={stats}>
        {(data) => {
          const waiting = data.openOrders + data.needsSeller + data.stock.unconfirmed;
          return (
            <>
              <section className="panel overflow-hidden" aria-label={t("s.over.attention")}>
                {waiting ? (
                  <ul className="divide-y divide-line">
                    <Todo page="orders" count={data.openOrders} label={t("s.over.orders")} />
                    <Todo page="enquiries" count={data.needsSeller} label={t("s.over.questions")} />
                    <Todo page="products" count={data.stock.unconfirmed} label={t("s.over.stock")} />
                  </ul>
                ) : (
                  <p className="px-4 py-4">{t("s.over.nothing")}</p>
                )}
              </section>
              <dl className="mt-6 grid grid-cols-2 divide-line border-y border-line max-lg:gap-y-2 lg:grid-cols-4 lg:divide-x">
                <Figure label={t("s.over.listed")} value={data.products} note={t("s.over.inStock", { n: data.stock.available })} />
                <Figure label={t("s.over.confirmed")} value={data.orders.confirmed ?? 0} />
                <Figure label={t("s.over.conversations")} value={data.enquiries} />
                <Figure label={t("s.over.answers")} value={data.agent.answered} note={t("s.over.passed", { n: data.agent.escalated })} />
              </dl>
            </>
          );
        }}
      </Loaded>
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-semibold">{t("s.over.recent")}</h2>
        <Loaded from={orders}>
          {(orderRows) => (
            <Loaded from={threads}>
              {(threadRows) => {
                const events = recentActivity(orderRows, threadRows);
                if (!events.length) return <Empty title={t("s.over.none")} text={t("s.over.noneText")} />;
                return (
                  <ul className="divide-y divide-line border-t border-line">
                    {events.map((event) => (
                      <li key={event.key}>
                        <a href={event.link} className="flex items-center gap-3 py-3">
                          <Thumb product={event.product} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{event.product.name}</span>
                            <span className="block truncate text-muted">{event.text}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            {event.tag}
                            <span className="block text-[13px] text-muted">{timeAgo(event.time)}</span>
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                );
              }}
            </Loaded>
          )}
        </Loaded>
      </section>
      <Demand />
    </>
  );
}
