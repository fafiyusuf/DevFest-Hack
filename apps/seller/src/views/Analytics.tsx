import { useState } from "react";
import { etb, ORDER_LABELS, plural } from "../../../shared/format";
import type { OrderStatus } from "../../../shared/types";
import type { Stats } from "../api";
import { Empty, Loaded, PageHeader, Thumb } from "../ui";

// Checked for colour-vision deficiency and contrast against the #fffdf8 surface.
const SERIES = [
  { key: "orders", label: "Order requests", color: "#1f7a55" },
  { key: "enquiries", label: "New enquiries", color: "#c07a1c" },
] as const;

const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function DailyChart({ daily }: { daily: Stats["daily"] }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(...daily.flatMap((day) => [day.orders, day.enquiries]));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((size) => peak / size <= 4) ?? Math.ceil(peak / 4);
  const top = Math.max(step * Math.ceil(peak / step), step);
  const ticks = Array.from({ length: top / step + 1 }, (_, index) => index * step);
  const day = active === null ? null : daily[active];

  return (
    <figure>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Requests and enquiries per day</span>
        <span className="flex gap-4 text-sm text-muted">
          {SERIES.map((series) => (
            <span key={series.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: series.color }} /> {series.label}
            </span>
          ))}
        </span>
      </figcaption>
      <p className="h-6 text-sm text-muted" aria-hidden="true">
        {day ? `${shortDate(day.date)}: ${plural(day.orders, "order request")}, ${plural(day.enquiries, "new enquiry", "new enquiries")}` : "Last 14 days"}
      </p>
      <div className="relative mt-3 ml-7 h-48" aria-hidden="true">
        {ticks.map((tick) => (
          <div key={tick} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(tick / top) * 100}%` }}>
            <span className="absolute -left-7 w-5 -translate-y-1/2 text-right text-[13px] text-muted">{tick}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex" onMouseLeave={() => setActive(null)}>
          {daily.map((item, index) => (
            <div
              key={item.date}
              onMouseEnter={() => setActive(index)}
              onClick={() => setActive(index)}
              className={`flex h-full flex-1 items-end justify-center gap-0.5 ${active === index ? "bg-forest-tint/60" : ""}`}
            >
              {SERIES.map((series) => (
                <span key={series.key} className="w-[30%] max-w-4 rounded-t" style={{ height: `${(item[series.key] / top) * 100}%`, background: series.color }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 ml-7 flex text-[13px] text-muted" aria-hidden="true">
        {daily.map((item, index) => (
          <span key={item.date} className="flex-1 text-center whitespace-nowrap">
            {(daily.length - 1 - index) % 4 === 0 ? shortDate(item.date) : ""}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-forest">Show as a table</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Day</th>
              {SERIES.map((series) => (
                <th key={series.key} className="py-1 text-right font-medium">
                  {series.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {daily.map((item) => (
              <tr key={item.date} className="border-t border-line">
                <td className="py-1">{shortDate(item.date)}</td>
                <td className="text-right">{item.orders}</td>
                <td className="text-right">{item.enquiries}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export default function Analytics({ stats }: { stats: { data?: Stats; error?: string; reload: () => void } }) {
  return (
    <>
      <PageHeader title="Analytics" text="Counted from your own requests and conversations. Nothing is estimated." />
      <Loaded from={stats}>
        {(data) => {
          const statuses = (Object.keys(ORDER_LABELS) as OrderStatus[]).map((status) => ({ status, count: data.orders[status] ?? 0 }));
          const total = statuses.reduce((sum, item) => sum + item.count, 0);
          if (!total && !data.enquiries) return <Empty title="Nothing to count yet" text="Numbers appear after the first request or enquiry." />;
          const replies = data.agent.answered + data.agent.escalated;
          return (
            <div className="space-y-8">
              <div className="panel p-5">
                <DailyChart daily={data.daily} />
              </div>
              <div className="grid gap-8 lg:grid-cols-2">
                <section>
                  <h2 className="text-lg font-semibold">Order requests by status</h2>
                  <dl className="mt-2 divide-y divide-line border-y border-line">
                    {statuses.map((item) => (
                      <div key={item.status} className="flex justify-between py-2.5">
                        <dt>{ORDER_LABELS[item.status]}</dt>
                        <dd className="font-semibold">{item.count}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <section>
                  <h2 className="text-lg font-semibold">AI agent replies</h2>
                  <dl className="mt-2 divide-y divide-line border-y border-line">
                    <div className="flex justify-between py-2.5">
                      <dt>Answered alone</dt>
                      <dd className="font-semibold">{data.agent.answered}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt>Passed to you</dt>
                      <dd className="font-semibold">{data.agent.escalated}</dd>
                    </div>
                  </dl>
                  <p className="mt-2 text-muted">{replies ? `${plural(replies, "reply", "replies")} in ${plural(data.enquiries, "conversation")}.` : "The agent has not replied to anyone yet."}</p>
                </section>
              </div>
              <section>
                <h2 className="text-lg font-semibold">Products shoppers ask for most</h2>
                {data.topProducts.length ? (
                  <ul className="mt-2 divide-y divide-line border-y border-line">
                    {data.topProducts.map((product) => (
                      <li key={product.id} className="flex items-center gap-3 py-3">
                        <Thumb product={product} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{product.name}</span>
                          <span className="text-muted">{etb(product.priceEtb)}</span>
                        </span>
                        <span className="text-right">
                          {plural(product.requests, "request")}
                          <span className="block text-muted">{plural(product.enquiries, "chat")}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-muted">No listed product has a request or enquiry yet.</p>
                )}
              </section>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
