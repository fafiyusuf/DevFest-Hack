import { Alert, App, Button, Input, Select, Switch } from "antd";
import { Check, CircleHelp, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { shortDate } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type AgentReply, type Shop, type Stats } from "../api";
import { href, useSession } from "../nav";
import { Loaded, PageHeader } from "../ui";
import { Steps } from "./Trace";

const FACTS: { key: keyof Shop; label: TextKey }[] = [
  { key: "location", label: "s.set.location" },
  { key: "openingHours", label: "s.set.hours" },
  { key: "phone", label: "s.set.phone" },
  { key: "deliveryPolicy", label: "s.set.delivery" },
  { key: "paymentPolicy", label: "s.set.payment" },
  { key: "returnPolicy", label: "s.set.returns" },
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
      <h2 className="text-lg font-semibold">{t("s.agent.try")}</h2>
      <p className="text-muted">{t("s.agent.tryText")}</p>
      <div className="mt-3 space-y-3">
        <Select
          aria-label={t("s.agent.about")}
          allowClear
          showSearch={{ optionFilterProp: "label" }}
          placeholder={t("s.agent.about")}
          value={productId}
          onChange={(value) => setProductId(value ?? null)}
          options={products.data?.map((product) => ({ value: product.id, label: product.name }))}
          style={{ width: "100%" }}
        />
        <Input.TextArea aria-label={t("s.agent.question")} rows={3} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={t("s.agent.questionHint")} />
        <Button type="primary" disabled={!question.trim() || !aiConfigured} loading={state.busy} onClick={ask}>
          {t("s.agent.ask")}
        </Button>
        {state.error && <Alert type="error" showIcon title={state.error} />}
        {state.reply && (
          <div className="rounded-card bg-forest-tint p-4" aria-live="polite">
            <p className="whitespace-pre-wrap">{state.reply.text}</p>
            <p className={`mt-2 text-sm font-semibold ${state.reply.escalated ? "text-gold" : "text-emerald"}`}>
              {state.reply.escalated ? t("s.agent.wouldAsk", { reason: state.reply.reason ?? "" }) : t("s.agent.alone")}
            </p>
            <Steps steps={state.reply.steps} />
          </div>
        )}
      </div>
    </section>
  );
}

function TelegramPanel() {
  const { telegramConnected } = useSession();
  const { message } = App.useApp();
  const [link, setLink] = useState("");
  async function connect() {
    try {
      setLink((await api.telegramLink()).url);
    } catch (cause) {
      void message.error(errorText(cause));
    }
  }
  return (
    <div className="panel mt-3 flex flex-wrap items-center gap-4 p-4">
      <Send size={20} className={telegramConnected ? "text-emerald" : "text-gold"} />
      <div className="flex-1">
        <p className="font-semibold">{t("s.tg.title")}</p>
        <p className="text-muted">{t(telegramConnected ? "s.tg.on" : "s.tg.off")}</p>
        {link && (
          <a href={link} target="_blank" rel="noreferrer" className="font-semibold break-all text-forest underline underline-offset-4">
            {link}
          </a>
        )}
      </div>
      {!link && (
        <Button type={telegramConnected ? "default" : "primary"} onClick={connect}>
          {t(telegramConnected ? "s.tg.reconnect" : "s.tg.connect")}
        </Button>
      )}
    </div>
  );
}

function Learned() {
  const { message } = App.useApp();
  const knowledge = useLoad(api.knowledge, "knowledge", 15_000);
  async function forget(id: string) {
    try {
      await api.forget(id);
      void message.success(t("s.know.forgotten"));
    } catch (cause) {
      void message.error(errorText(cause));
    }
    void knowledge.reload();
  }
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{t("s.know.title")}</h2>
      <Loaded from={knowledge}>
        {(rows) =>
          rows.length ? (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {rows.map((row) => (
                <li key={row.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted">{row.question}</p>
                    <p className="font-semibold">{row.answer}</p>
                    <p className="text-sm text-muted">
                      {row.product?.name ?? t("s.know.wholeShop")}
                      {row.expiresAt && `. ${t("s.know.expires", { when: shortDate(row.expiresAt) })}`}
                    </p>
                  </div>
                  <Button type="text" danger aria-label={t("s.know.forget")} title={t("s.know.forget")} icon={<Trash2 size={17} />} onClick={() => forget(row.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-muted">{t("s.know.none")}</p>
          )
        }
      </Loaded>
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
      <PageHeader title={t("s.nav.agent")} text={t("s.agent.text")} />
      {!aiConfigured && (
        <Alert
          type="warning"
          showIcon
          title={t("s.agent.off")}
          description={t("s.agent.offText")}
          style={{ marginBottom: 20 }}
        />
      )}
      <div className="panel flex flex-wrap items-center gap-4 p-4">
        <Switch checked={shop.agentEnabled} loading={saving} onChange={toggle} aria-label={t("s.agent.auto")} />
        <div className="flex-1">
          <p className="font-semibold">{t(shop.agentEnabled ? "s.agent.auto" : "s.agent.isOff")}</p>
          <p className="text-muted">{t(shop.agentEnabled ? "s.agent.autoText" : "s.agent.isOffText")}</p>
        </div>
        {stats && (
          <p className="text-muted">
            {t("s.agent.counts", stats.agent)}
          </p>
        )}
      </div>

      <TelegramPanel />
      <Learned />

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold">{t("s.agent.knows")}</h2>
          <p className="text-muted">
            {t("s.agent.knowsText")}
          </p>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {FACTS.map(({ key, label }) => {
              const value = shop[key];
              return (
                <li key={key} className="flex gap-3 py-3">
                  {value ? <Check size={18} className="mt-0.5 shrink-0 text-emerald" /> : <CircleHelp size={18} className="mt-0.5 shrink-0 text-gold" />}
                  <div>
                    <p className="font-semibold">{t(label)}</p>
                    <p className={value ? "" : "text-gold"}>{value || t("s.agent.missing")}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <a href={href("settings")} className="mt-3 inline-block font-semibold text-forest underline underline-offset-4">
            {t("s.agent.editDetails")}
          </a>
        </section>
        <TryIt />
      </div>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="text-lg font-semibold">{t("s.agent.never")}</h2>
        <p className="mt-1 max-w-3xl text-muted">
          {t("s.agent.neverText")}
        </p>
      </section>
    </>
  );
}
