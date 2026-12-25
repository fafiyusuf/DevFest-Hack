import { Camera } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { conditionLabel } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import { specsOf, type ProductInput, type Specs } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { merchant, type ImportCandidate, type SellerProduct } from "../api";
import { ErrorNote, ProductImage, TopBar } from "../components/ui";
import { useShared } from "../nav";
import { haptic } from "../telegram";
import { Labelled, useAction } from "./Sell";

/** What the post says replaces what is listed. What it does not say stays as it was, or empty. */
function startValues(product?: SellerProduct, post?: ImportCandidate) {
  const { cpu: _cpu, ramGb: _ramGb, storageGb: _storageGb, moreSpecs: _more, isProduct: _isProduct, ...stated } = post?.fields ?? {};
  const fromPost = Object.fromEntries(Object.entries(stated).filter(([, value]) => value !== null)) as Partial<ProductInput>;
  const specs: Specs = { ...product?.specs, ...specsOf(post?.fields ?? {}) };
  return { ...product, ...fromPost, specs };
}

export default function SellProduct({ product, post }: { product?: SellerProduct; post?: ImportCandidate }) {
  const { back, replace } = useShared();
  const me = useLoad(merchant.me, "merchant");
  const { busy, error, run } = useAction();
  const [start] = useState(() => startValues(product, post));
  const [file, setFile] = useState<File | null>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const [deleting, setDeleting] = useState(false);
  // Set once a new product is stored, so retrying a failed photo does not create it twice.
  const [savedId, setSavedId] = useState(product?.id);
  const uploads = Boolean(me.data?.shop && me.data.uploadsConfigured);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim() || null;
    // Specifications this short form does not show are kept.
    const { cpu: _cpu, ramGb: _ramGb, storageGb: _storageGb, ...specs } = start.specs;
    const cpu = text("cpu");
    if (cpu) specs.cpu = cpu;
    for (const name of ["ramGb", "storageGb"]) if (text(name)) specs[name] = Number(text(name));
    const stock = text("stock");
    const input: ProductInput = {
      name: text("name") ?? "",
      category: text("category") ?? "",
      brand: text("brand"),
      model: text("model"),
      priceEtb: Number(text("priceEtb")),
      minPriceEtb: text("minPriceEtb") ? Number(text("minPriceEtb")) : null,
      condition: text("condition") ?? "",
      available: stock === "yes" ? true : stock === "no" ? false : null,
      description: text("description"),
      specs,
    };
    const done = await run(async () => {
      if (input.minPriceEtb && input.minPriceEtb >= input.priceEtb) throw new Error(t("s.prod.minPriceHigh"));
      if (post) return merchant.publishImport(post.id, { ...input, usePhoto: form.has("usePhoto") });
      const saved = savedId ? await merchant.updateProduct(savedId, input) : await merchant.createProduct(input);
      setSavedId(saved.id);
      if (!file) return;
      await merchant.uploadPhoto(saved.id, file).catch((cause: unknown) => {
        throw new Error(t("s.prod.photoNotSaved", { error: cause instanceof Error ? cause.message : "" }), { cause });
      });
    });
    haptic(done ? "success" : "error");
    if (done) back();
  }

  return (
    <>
      <TopBar title={t(post ? "sell.review" : product ? "s.prod.edit" : "s.prod.add")} />
      <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4 p-4">
        {post && (
          <>
            <p className="max-h-40 overflow-y-auto rounded-control bg-forest-tint px-3 py-2.5 text-[15px] whitespace-pre-wrap">{post.text}</p>
            <p className="text-sm text-gold">{t("sell.fromPost")}</p>
          </>
        )}
        {!post && uploads && (
          <label className="relative grid aspect-[16/10] w-full cursor-pointer place-items-center overflow-hidden rounded-card border-2 border-dashed border-line bg-surface text-center focus-within:border-forest">
            {preview ? <img src={preview} alt="" className="absolute inset-0 size-full object-cover" /> : product?.imageUrl && <ProductImage product={product} className="absolute inset-0 size-full" />}
            <span className={preview || product?.imageUrl ? "absolute right-3 bottom-3 flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-semibold shadow-card" : "flex flex-col items-center gap-1 p-4 font-semibold text-forest"}>
              <Camera size={preview || product?.imageUrl ? 18 : 30} /> {t("s.prod.choosePhoto")}
              {!preview && !product?.imageUrl && <span className="text-[13px] font-normal text-muted">{t("s.prod.photoHint")}</span>}
            </span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="sr-only" />
          </label>
        )}
        <Labelled label={t("field.name")}>
          <input name="name" required minLength={2} maxLength={120} defaultValue={start.name} className="field" />
        </Labelled>
        <div className="grid grid-cols-2 gap-3">
          <Labelled label={t("s.prod.price")}>
            <input name="priceEtb" type="number" inputMode="numeric" required min={1} max={1_000_000_000} step={1} defaultValue={start.priceEtb} className="field" />
          </Labelled>
          <Labelled label={t("field.condition")}>
            <select name="condition" required defaultValue={start.condition ?? ""} className="field">
              <option value="" disabled>
                {t("sell.choose")}
              </option>
              {["new", "used", "refurbished"].map((value) => (
                <option key={value} value={value}>
                  {conditionLabel(value)}
                </option>
              ))}
            </select>
          </Labelled>
        </div>
        <div>
          <Labelled label={t("s.prod.minPrice")}>
            <input name="minPriceEtb" type="number" inputMode="numeric" min={1} max={1_000_000_000} step={1} defaultValue={product?.minPriceEtb ?? ""} aria-describedby="min-price-hint" className="field" />
          </Labelled>
          <p id="min-price-hint" className="mt-1.5 text-[13px] text-muted">
            {t("s.prod.minPriceHint")}
          </p>
        </div>
        <Labelled label={t("s.prod.stock")}>
          <select name="stock" defaultValue={start.available === true ? "yes" : start.available === false ? "no" : ""} className="field">
            <option value="">{t("s.stock.unknown")}</option>
            <option value="yes">{t("stock.yes")}</option>
            <option value="no">{t("stock.no")}</option>
          </select>
        </Labelled>
        <div className="grid grid-cols-2 gap-3">
          <Labelled label={t("s.prod.category")}>
            <input name="category" required minLength={2} maxLength={60} defaultValue={start.category} className="field" />
          </Labelled>
          <Labelled label={t("field.brand")}>
            <input name="brand" maxLength={60} defaultValue={start.brand ?? ""} className="field" />
          </Labelled>
          <Labelled label={t("field.model")}>
            <input name="model" maxLength={80} defaultValue={start.model ?? ""} className="field" />
          </Labelled>
          <Labelled label={t("field.cpu")}>
            <input name="cpu" maxLength={120} defaultValue={start.specs.cpu} className="field" />
          </Labelled>
          <Labelled label={`${t("field.ram")}, GB`}>
            <input name="ramGb" type="number" inputMode="numeric" min={1} max={4096} defaultValue={start.specs.ramGb} className="field" />
          </Labelled>
          <Labelled label={`${t("field.storage")}, GB`}>
            <input name="storageGb" type="number" inputMode="numeric" min={1} max={1_000_000} defaultValue={start.specs.storageGb} className="field" />
          </Labelled>
        </div>
        <Labelled label={t("s.prod.description")}>
          <textarea name="description" rows={3} maxLength={2000} defaultValue={start.description ?? ""} placeholder={t("s.prod.descriptionHint")} className="field" />
        </Labelled>
        {post?.hasPhoto && uploads && (
          <label className="flex min-h-11 items-center gap-3">
            <input name="usePhoto" type="checkbox" defaultChecked className="size-5 accent-forest" /> {t("sell.usePhoto")}
          </label>
        )}
        {error && <ErrorNote message={error} />}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {t(busy ? "request.sending" : post ? "sell.publish" : "s.prod.save")}
        </button>
        {product && !post && !deleting && (
          <button type="button" onClick={() => setDeleting(true)} className="min-h-11 w-full text-sm font-semibold text-clay">
            {t("s.prod.delete")}
          </button>
        )}
        {product && deleting && (
          <div className="space-y-2 rounded-card border border-line bg-surface p-3">
            <p className="font-semibold">{t("s.prod.deleteTitle")}</p>
            <p className="text-sm text-muted">{t("s.prod.deleteText")}</p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  // The page before this one may be the deleted product.
                  if (await run(() => merchant.deleteProduct(product.id))) replace({ name: "sell", tab: "products" });
                }}
                className="btn flex-1 bg-clay text-surface"
              >
                {t("s.prod.delete")}
              </button>
              <button type="button" onClick={() => setDeleting(false)} className="btn-secondary flex-1">
                {t("s.goBack")}
              </button>
            </div>
          </div>
        )}
      </form>
    </>
  );
}
