import { Alert, App, Button, Input, Select, Switch } from "antd";
import { Check, CircleHelp } from "lucide-react";
import { useState } from "react";
import { plural } from "../../../shared/format";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type AgentReply, type Shop, type Stats } from "../api";
import { href, useSession } from "../nav";
import { PageHeader } from "../ui";

const FACTS: { key: keyof Shop; label: string }[] = [
  { key: "location", label: "Location" },
  { key: "openingHours", label: "Opening hours" },
  { key: "phone", label: "Phone" },
  { key: "deliveryPolicy", label: "Delivery" },
  { key: "paymentPolicy", label: "Payment" },
  { key: "returnPolicy", label: "Returns" },
];

function TryIt() {
  const products = useLoad(api.products, "products");
  const { aiConfigured } = useSession();
  const [question, setQuestion] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [state, setState] = useState<{ busy?: boolean; error?: string; reply?: AgentReply }>({});

  async function ask() {
    setState({ busy: true });
    try {
      setState({ reply: await api.testAgent(question.trim(), productId) });
    } catch (cause) {
      setState({ error: errorText(cause) });
    }
  }

  return (
    <section>
      <h2 className="text-lg font-semibold">Try your agent</h2>
      <p className="text-muted">Ask what a customer might ask. Nothing is sent or saved.</p>
      <div className="mt-3 space-y-3">
        <Select
          aria-label="Product the question is about"
          allowClear
          showSearch={{ optionFilterProp: "label" }}
          placeholder="About a product (optional)"
          value={productId}
          onChange={(value) => setProductId(value ?? null)}
          options={products.data?.map((product) => ({ value: product.id, label: product.name }))}
          style={{ width: "100%" }}
        />
        <Input.TextArea aria-label="Question" rows={3} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Do you deliver to Bole, and how much is it?" />
        <Button type="primary" disabled={!question.trim() || !aiConfigured} loading={state.busy} onClick={ask}>
          Ask
        </Button>
        {state.error && <Alert type="error" showIcon title={state.error} />}
        {state.reply && (
          <div className="rounded-card bg-forest-tint p-4" aria-live="polite">
            <p className="whitespace-pre-wrap">{state.reply.text}</p>
            <p className={`mt-2 text-sm font-semibold ${state.reply.escalated ? "text-gold" : "text-emerald"}`}>
              {state.reply.escalated ? `Would be passed to you: ${state.reply.reason}` : "Answered without your help"}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Agent({ stats }: { stats?: Stats }) {
  const { message } = App.useApp();
  const { shop, updateShop, aiConfigured } = useSession();
  const [saving, setSaving] = useState(false);

  async function toggle(agentEnabled: boolean) {
    setSaving(true);
    try {
      const { id: _id, isSample: _isSample, ...settings } = shop;
      updateShop(await api.saveShop({ ...settings, agentEnabled }));
    } catch (cause) {
      void message.error(errorText(cause));
    }
    setSaving(false);
  }

  return (
    <>
      <PageHeader title="AI Business Agent" text="Answers customers from your catalogue and policies, and passes everything else to you." />
      {!aiConfigured && (
        <Alert
          type="warning"
          showIcon
          title="The AI agent is not connected"
          description="GEMINI_API_KEY is not set on the server. Customer questions go straight to you."
          style={{ marginBottom: 20 }}
        />
      )}
      <div className="panel flex flex-wrap items-center gap-4 p-4">
        <Switch checked={shop.agentEnabled} loading={saving} onChange={toggle} aria-label="Answer customers automatically" />
        <div className="flex-1">
          <p className="font-semibold">{shop.agentEnabled ? "Answering customers automatically" : "Switched off"}</p>
          <p className="text-muted">{shop.agentEnabled ? "You can take over any conversation." : "Every question waits for you."}</p>
        </div>
        {stats && (
          <p className="text-muted">
            <span className="font-semibold text-ink">{stats.agent.answered}</span> answered, <span className="font-semibold text-ink">{stats.agent.escalated}</span> passed to you
          </p>
        )}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold">What your agent knows</h2>
          <p className="text-muted">
            Your {stats ? plural(stats.products, "listed product") : "listed products"} and these shop details. It asks you about anything missing.
          </p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {FACTS.map(({ key, label }) => {
              const value = shop[key];
              return (
                <li key={key} className="flex gap-3 py-3">
                  {value ? <Check size={18} className="mt-0.5 shrink-0 text-emerald" /> : <CircleHelp size={18} className="mt-0.5 shrink-0 text-gold" />}
                  <div>
                    <p className="font-semibold">{label}</p>
                    <p className={value ? "" : "text-gold"}>{value || "Missing. Customers who ask will wait for you."}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <a href={href("settings")} className="mt-3 inline-block font-semibold text-forest underline underline-offset-4">
            Edit shop details
          </a>
        </section>
        <TryIt />
      </div>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="text-lg font-semibold">What it never does</h2>
        <p className="mt-1 max-w-3xl text-muted">
          It does not agree to discounts, confirm orders, or promise stock and delivery beyond what you wrote. A reply that contains a price, percentage or
          delivery time not found in your catalogue or shop details is blocked and the question comes to you.
        </p>
      </section>
    </>
  );
}
