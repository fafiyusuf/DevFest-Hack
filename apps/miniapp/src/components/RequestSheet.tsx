import { Minus, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { etb } from "../../../shared/format";
import { api, type Product } from "../api";
import { useShared } from "../nav";
import { t } from "../../../shared/i18n";
import { askToMessage, haptic } from "../telegram";
import { ErrorNote, Sheet } from "./ui";

export default function RequestSheet({ product, onClose }: { product: Product; onClose: () => void }) {
  const { go } = useShared();
  const price = product.yourPriceEtb ?? product.priceEtb;
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      await askToMessage();
      await api.createOrder({ productId: product.id, quantity, message: message.trim() || null });
      haptic("success");
      onClose();
      go({ name: "activity", tab: "requests" });
    } catch (cause) {
      haptic("error");
      setError(cause instanceof Error ? cause.message : t("error.generic"));
      setSending(false);
    }
  }

  return (
    <Sheet title={t("request.title")} text={`${product.name}, ${product.shop.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="mt-4 flex items-center justify-between">
          <span id="quantity-label" className="font-medium">
            {t("request.quantity")}
          </span>
          <div className="flex items-center gap-1" role="group" aria-labelledby="quantity-label">
            <button type="button" aria-label={t("request.fewer")} disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)} className="btn-secondary w-12 rounded-full px-0">
              <Minus size={18} />
            </button>
            <output className="w-10 text-center font-semibold">{quantity}</output>
            <button type="button" aria-label={t("request.more")} disabled={quantity === 100} onClick={() => setQuantity(quantity + 1)} className="btn-secondary w-12 rounded-full px-0">
              <Plus size={18} />
            </button>
          </div>
        </div>

        <label className="mt-4 block font-medium" htmlFor="request-message">
          {t("request.message")}
        </label>
        <textarea
          id="request-message"
          rows={3}
          maxLength={500}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={t("request.placeholder")}
          className="field mt-1.5 resize-none"
        />

        <div className="mt-4 flex items-baseline justify-between border-t border-line pt-3">
          <span className="text-muted">
            {t("request.total")} {price < product.priceEtb && <s>{etb(product.priceEtb * quantity)}</s>}
          </span>
          <span className="text-2xl font-bold text-forest">{etb(price * quantity)}</span>
        </div>
        {price < product.priceEtb && <p className="mt-1 text-sm font-medium text-emerald">{t("thread.yourPrice", { price: etb(price) })}</p>}
        <p className="mt-1 text-sm text-muted">{t("request.note")}</p>

        {error && (
          <div className="mt-3">
            <ErrorNote message={error} />
          </div>
        )}
        <button type="submit" disabled={sending} className="btn-primary mt-4 w-full">
          {t(sending ? "request.sending" : "request.send")}
        </button>
      </form>
    </Sheet>
  );
}
