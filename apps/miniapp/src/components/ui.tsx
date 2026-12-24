import { ArrowLeft, ImageOff, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { availabilityLabel, isIllustrative, orderLabel } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import type { OrderStatus } from "../../../shared/types";
import { apiAssetUrl } from "../api";
import { useShared } from "../nav";

export function TopBar({ title, children }: { title: string; children?: ReactNode }) {
  const { back } = useShared();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b border-line bg-ivory px-2">
      <button type="button" onClick={back} aria-label={t("common.back")} className="grid size-11 shrink-0 place-items-center rounded-control">
        <ArrowLeft size={20} />
      </button>
      <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{title}</h1>
      {children}
    </header>
  );
}

export function ProductImage({ product, className = "" }: { product: { name: string; imageUrl: string | null }; className?: string }) {
  if (!product.imageUrl) {
    return (
      <div className={`grid place-items-center bg-forest-tint text-muted ${className}`} role="img" aria-label={t("common.noPhoto")}>
        <ImageOff size={20} />
      </div>
    );
  }
  const alt = isIllustrative(product.imageUrl) ? `${product.name}. ${t("common.illustrative")}` : product.name;
  return <img src={apiAssetUrl(product.imageUrl)} alt={alt} loading="lazy" className={`object-cover ${className}`} />;
}

export function SampleTag({ className = "" }: { className?: string }) {
  return <span className={`rounded bg-gold-tint px-1.5 py-0.5 text-xs font-semibold text-gold ${className}`}>{t("common.sample")}</span>;
}

export function Availability({ available }: { available: boolean | null }) {
  const color = available === null ? "text-gold" : available ? "text-emerald" : "text-clay";
  return <span className={`text-[13px] font-medium ${color}`}>{availabilityLabel(available)}</span>;
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: "bg-gold-tint text-gold",
  under_review: "bg-gold-tint text-gold",
  confirmed: "bg-emerald-tint text-emerald",
  rejected: "bg-clay-tint text-clay",
  cancelled: "bg-line text-muted",
};

export function OrderBadge({ status }: { status: OrderStatus }) {
  return <span className={`rounded px-2 py-0.5 text-[13px] font-semibold ${STATUS_STYLES[status]}`}>{orderLabel(status)}</span>;
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-control bg-clay-tint px-3 py-2.5 text-sm text-clay">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-9 shrink-0 font-semibold underline underline-offset-2">
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{text}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center justify-center gap-2 py-14 text-sm text-muted" role="status">
      <LoaderCircle size={18} className="animate-spin" /> {label}
    </p>
  );
}

export function TelegramOnly() {
  return (
    <p className="rounded-control bg-gold-tint px-3 py-2.5 text-sm text-gold">
      {t("common.telegramOnly")}
    </p>
  );
}
