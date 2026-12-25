import { Alert, App, Button, Input, Popconfirm } from "antd";
import { Check, Pencil, Send, Unlink } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { conditionLabel, etb, shortDate, specEntries, specLabel, specValue } from "../../../shared/format";
import { t, type TextKey } from "../../../shared/i18n";
import { specsOf, type ImportCandidate } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type ImportResult, type ProductInput } from "../api";
import { Empty, Loaded, PageHeader, SampleTag, StockTag, Thumb } from "../ui";
import { Editor } from "./Products";

/** Enough for a first catalogue. Importing again continues with what is new. */
const MOST_POSTS = 100;

/** Null when the post leaves out something every listing needs. */
function readyInput({ fields }: ImportCandidate): ProductInput | null {
  const { name, category, priceEtb, condition } = fields;
  if (!name || !category || !priceEtb || !condition) return null;
  return { name, category, priceEtb, condition, brand: fields.brand ?? null, model: fields.model ?? null, available: fields.available ?? null, description: fields.description ?? null, minPriceEtb: null, specs: specsOf(fields) };
}

function missing({ fields }: ImportCandidate) {
  const needed: [keyof typeof fields, TextKey][] = [["name", "field.name"], ["category", "s.prod.category"], ["priceEtb", "field.price"], ["condition", "field.condition"]];
  return needed.filter(([key]) => !fields[key]).map(([, label]) => t(label));
}

export default function Import() {
  const { message } = App.useApp();
  const imports = useLoad(api.imports, "imports", 15_000);
  const [typed, setTyped] = useState<string | null>(null);
  const [total, setTotal] = useState<ImportResult | null>(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<ImportCandidate | null>(null);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => void (left.current = true);
  }, []);
  const username = typed ?? imports.data?.channel ?? "";

  async function run(event: FormEvent) {
    event.preventDefault();
    setRunning(true);
    setError("");
    setTotal(null);
    try {
      let sum: ImportResult | null = null;
      do {
        const page: ImportResult = await api.importChannel(username, sum?.next ?? undefined);
        sum = sum
          ? { ...page, title: sum.title, seen: sum.seen + page.seen, added: sum.added + page.added, already: sum.already + page.already, notProducts: sum.notProducts + page.notProducts, failed: sum.failed + page.failed }
          : page;
        setTotal(sum);
        void imports.reload();
      } while (sum.next && sum.seen < MOST_POSTS && !left.current);
    } catch (cause) {
      setError(errorText(cause));
    }
    setRunning(false);
  }

  async function act(key: string, action: () => Promise<unknown>, done?: string) {
    setBusy(key);
    try {
      await action();
      if (done) void message.success(done);
    } catch (cause) {
      void message.error(errorText(cause));
    }
    await imports.reload();
    setBusy(null);
  }

  return (
    <>
      <PageHeader title={t("s.imp.title")} text={t("s.imp.text")} />
      {imports.data?.channel && (
        <section className="panel mb-4 flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="min-w-0 flex-1 basis-64">{t("sell.connected", { name: imports.data.channel })}</p>
          <Popconfirm
            title={t("sell.disconnectTitle", { name: imports.data.channel })}
            description={t("sell.disconnectText")}
            okText={t("sell.disconnect")}
            cancelText={t("s.goBack")}
            okButtonProps={{ danger: true }}
            placement="bottomRight"
            styles={{ root: { maxWidth: 360 } }}
            onConfirm={() =>
              act("disconnect", async () => {
                await api.disconnectChannel();
                setTyped(null);
                setTotal(null);
              })
            }
          >
            <Button danger icon={<Unlink size={16} />} loading={busy === "disconnect"} disabled={running || busy !== null}>
              {t("sell.disconnect")}
            </Button>
          </Popconfirm>
        </section>
      )}
      <form onSubmit={run} className="panel p-5">
        <label htmlFor="channel" className="font-semibold">
          {t("sell.channelField")}
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          <Input id="channel" value={username} onChange={(event) => setTyped(event.target.value)} placeholder="@myshop" maxLength={80} autoCapitalize="none" spellCheck={false} disabled={running} style={{ flex: "1 1 220px", maxWidth: 360 }} />
          <Button type="primary" htmlType="submit" icon={<Send size={16} />} loading={running} disabled={!username.trim()}>
            {t(running ? "s.imp.reading" : "s.imp.start")}
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted">{t("s.imp.own")}</p>
        {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}
        {total && (
          <div role="status" className="mt-4 border-t border-line pt-4">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {total.title} <span className="font-normal text-muted">@{total.username}</span> {total.demo && <SampleTag />}
            </p>
            <p className="mt-1 text-muted">{t("s.imp.result", { seen: total.seen, added: total.added, already: total.already, other: total.notProducts })}</p>
            {total.failed > 0 && <p className="mt-1 text-gold">{t("s.imp.failed", { n: total.failed })}</p>}
          </div>
        )}
      </form>

      <Loaded from={imports}>
        {({ drafts }) => {
          const ready = drafts.filter((draft) => draft.status === "review" && !draft.alreadyListed && readyInput(draft));
          return (
            <section className="mt-6">
              <div className="mb-3 flex min-h-10 flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">{t("s.imp.drafts", { n: drafts.length })}</h2>
                {ready.length > 1 && (
                  <Button
                    icon={<Check size={16} />}
                    loading={busy === "all"}
                    disabled={busy !== null}
                    onClick={() =>
                      act("all", async () => {
                        for (const draft of ready) await api.publishImport(draft.id, readyInput(draft)!);
                      }, t("s.prod.saved"))
                    }
                  >
                    {t("s.imp.confirmAll", { n: ready.length })}
                  </Button>
                )}
              </div>
              {drafts.length === 0 && (
                <div className="panel">
                  <Empty title={t("sell.noPosts")} text={t("s.imp.none")} />
                </div>
              )}
              <ul className="grid gap-4 xl:grid-cols-2">
                {drafts.map((draft) => {
                  const { fields } = draft;
                  const input = readyInput(draft);
                  const lacks = missing(draft);
                  return (
                    <li key={draft.id} className="panel flex flex-col p-4">
                      <div className="flex gap-4">
                        <Thumb product={{ name: fields.name ?? "", imageUrl: draft.photoUrl ?? null }} className="h-24 w-24 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="leading-snug font-semibold break-words">{fields.name ?? t("common.notListed")}</p>
                          <p className="font-semibold text-forest">{fields.priceEtb ? etb(fields.priceEtb) : `${t("field.price")}: ${t("bot.notListed")}`}</p>
                          <p className="text-sm text-muted">{[fields.category, fields.brand, fields.model, fields.condition && conditionLabel(fields.condition)].filter(Boolean).join(" · ")}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <StockTag available={fields.available ?? null} />
                            {draft.demo && <SampleTag />}
                          </div>
                        </div>
                      </div>
                      <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {specEntries(specsOf(fields)).map(([key, value]) => (
                          <div key={key}>
                            <dt className="inline text-muted">{specLabel(key)}: </dt>
                            <dd className="inline font-medium">{specValue(key, value)}</dd>
                          </div>
                        ))}
                      </dl>
                      <details className="mt-3 text-sm">
                        <summary className="cursor-pointer font-medium text-forest">
                          {t("s.imp.post")}, {shortDate(draft.observedAt)}
                        </summary>
                        <p className="mt-2 rounded-control bg-forest-tint px-3 py-2 break-words whitespace-pre-wrap">{draft.text}</p>
                        <a href={draft.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block font-medium text-forest underline underline-offset-2">
                          {t("price.source")}
                        </a>
                      </details>
                      {draft.status === "changed" && <p className="mt-2 text-sm font-medium text-gold">{t("sell.changed")}</p>}
                      {draft.alreadyListed && <p className="mt-2 text-sm font-medium text-gold">{t("sell.already", { name: draft.alreadyListed.name, price: etb(draft.alreadyListed.priceEtb) })}</p>}
                      {lacks.length > 0 && <p className="mt-2 text-sm font-medium text-gold">{t("s.imp.missingFields", { fields: lacks.join(", ") })}</p>}
                      <div className="mt-auto flex flex-wrap gap-2 pt-4">
                        {input && draft.status === "review" && (
                          <Button type="primary" icon={<Check size={16} />} loading={busy === draft.id} disabled={busy !== null} onClick={() => act(draft.id, () => api.publishImport(draft.id, input), t("s.prod.saved"))}>
                            {t("bot.confirm")}
                          </Button>
                        )}
                        <Button type={input && draft.status === "review" ? "default" : "primary"} icon={<Pencil size={15} />} disabled={busy !== null} onClick={() => setEditing(draft)}>
                          {t(input ? "s.imp.edit" : "s.imp.fill")}
                        </Button>
                        <Button type="text" disabled={busy !== null} onClick={() => act(draft.id, () => api.dismissImport(draft.id))}>
                          {t("sell.dismiss")}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        }}
      </Loaded>
      {editing && <PostEditor post={editing} onClose={() => setEditing(null)} onSaved={() => void imports.reload()} />}
    </>
  );
}

/** An edited post opens on top of the listing it already became. */
function PostEditor({ post, onClose, onSaved }: { post: ImportCandidate; onClose: () => void; onSaved: () => void }) {
  const products = useLoad(api.products, "products");
  if (post.productId && !products.data) return null;
  return <Editor post={post} product={products.data?.find((product) => product.id === post.productId) ?? null} onClose={onClose} onSaved={onSaved} />;
}
