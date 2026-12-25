import { t } from "../../../shared/i18n";
import { merchant } from "../api";
import { useAction } from "../views/Sell";
import { ErrorNote, Sheet } from "./ui";

/** Asks once before a product leaves the shop. */
export default function RemoveProduct({ product, onClose, onRemoved }: { product: { id: string; name: string }; onClose: () => void; onRemoved: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <Sheet title={t("s.prod.deleteTitle")} text={product.name} onClose={onClose}>
      <p className="mt-3">{t("s.prod.deleteText")}</p>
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
            if (await run(() => merchant.deleteProduct(product.id))) onRemoved();
          }}
          className="btn flex-1 bg-clay text-surface"
        >
          {t("s.prod.delete")}
        </button>
        <button type="button" onClick={onClose} className="btn-secondary flex-1">
          {t("s.goBack")}
        </button>
      </div>
    </Sheet>
  );
}
