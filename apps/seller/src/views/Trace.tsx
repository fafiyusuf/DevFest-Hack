import { Bot, CircleCheck, CircleHelp, ShieldAlert, TriangleAlert, Wrench } from "lucide-react";
import { timeAgo } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import type { Run, Step } from "../api";

const TOOLS: Record<string, TextKey> = {
  search_catalog: "s.trace.search_catalog",
  get_product: "s.trace.get_product",
  search_shop_knowledge: "s.trace.search_shop_knowledge",
  compare_products: "s.trace.compare_products",
  get_price_insight: "s.trace.get_price_insight",
  ask_owner: "s.trace.ask_owner",
  check_offer: "s.trace.check_offer",
  create_order_request: "s.trace.create_order_request",
  update_conversation_summary: "s.trace.update_conversation_summary",
};

const show = (value: unknown) => JSON.stringify(value, null, 2);

/** Exactly what was stored for the run: each tool call, what came back, and why it ended as it did. */
export function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="mt-2 space-y-1.5 text-sm">
      {steps.map((step, index) => (
        <li key={index} className="flex gap-2">
          {step.type === "tool" ? (
            <>
              <Wrench size={15} className="mt-0.5 shrink-0 text-forest" />
              <details className="min-w-0 flex-1">
                <summary className="cursor-pointer">
                  <span className="font-semibold">{step.tool in TOOLS ? t(TOOLS[step.tool]) : step.tool}</span> <code className="text-muted">{step.tool}</code>
                </summary>
                <p className="mt-1 text-muted">{t("s.trace.evidence")}</p>
                <pre className="max-h-56 overflow-auto rounded-control bg-ivory p-2 text-xs whitespace-pre-wrap">
                  {show(step.args)}
                  {"\n→ "}
                  {show(step.result)}
                </pre>
              </details>
            </>
          ) : step.type === "blocked" ? (
            <>
              <ShieldAlert size={15} className="mt-0.5 shrink-0 text-clay" />
              <span>
                <span className="font-semibold text-clay">{t("s.trace.blocked")}:</span> “{step.text}” <span className="text-muted">{step.reason}</span>
              </span>
            </>
          ) : (
            <>
              <Bot size={15} className="mt-0.5 shrink-0 text-emerald" />
              <span>{step.text}</span>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

const OUTCOMES = {
  replied: ["s.trace.replied", CircleCheck, "text-emerald"],
  asked_owner: ["s.trace.asked_owner", CircleHelp, "text-gold"],
  failed: ["s.trace.failed", TriangleAlert, "text-clay"],
} as const;

export default function Trace({ runs }: { runs: Run[] }) {
  if (!runs.length) return null;
  return (
    <section className="rounded-card border border-line bg-surface p-3">
      <h3 className="font-semibold">{t("s.trace.title")}</h3>
      <ul className="mt-1 divide-y divide-line">
        {runs.map((run, index) => {
          const [label, Icon, color] = OUTCOMES[run.outcome];
          return (
            <li key={run.id} className="py-2">
              <details open={index === 0}>
                <summary className="cursor-pointer text-sm">
                  <Icon size={15} className={`mr-1 inline ${color}`} />
                  <span className={`font-semibold ${color}`}>{t(label)}</span>{" "}
                  <span className="text-muted">
                    {timeAgo(run.createdAt)}, {t("s.trace.time", { s: (run.latencyMs / 1000).toFixed(1), tokens: run.tokens })}
                  </span>
                </summary>
                <Steps steps={run.steps} />
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
