import { Alert, App, Button } from "antd";
import { Check, Sparkles } from "lucide-react";
import { useState } from "react";
import { longDate } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import { api, errorText } from "../api";
import { useSession } from "../nav";

/** The free trial. There is no payment anywhere in the app. */
export default function ProCard() {
  const { message } = App.useApp();
  const { shop, updateShop } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = shop.proUntil !== null && new Date(shop.proUntil) > new Date();

  async function start() {
    setBusy(true);
    setError("");
    try {
      const next = await api.startPro();
      updateShop(next);
      void message.success(t("pro.active", { date: longDate(next.proUntil!) }));
    } catch (cause) {
      setError(errorText(cause));
    }
    setBusy(false);
  }

  return (
    <section className="panel mb-6 p-5">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-[#e6b04a] text-ink">
          <Sparkles size={20} />
        </span>
        <div className="min-w-52 flex-1">
          <h2 className="text-lg font-semibold">{t("pro.title")}</h2>
          <p className="text-sm text-muted">{shop.proUntil ? t(active ? "pro.active" : "pro.ended", { date: longDate(shop.proUntil) }) : t("pro.text")}</p>
        </div>
        {!shop.proUntil && (
          <div className="text-center">
            <Button type="primary" loading={busy} onClick={start}>
              {t("pro.start")}
            </Button>
            <p className="mt-1 text-[13px] text-muted">{t("pro.free")}</p>
          </div>
        )}
      </div>
      {!active && (
        <ul className="mt-4 space-y-1.5 text-[15px]">
          {(["pro.benefit1", "pro.benefit2", "pro.fair"] as const).map((key) => (
            <li key={key} className="flex gap-2">
              <Check size={18} className="mt-0.5 shrink-0 text-emerald" /> {t(key)}
            </li>
          ))}
        </ul>
      )}
      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}
    </section>
  );
}
