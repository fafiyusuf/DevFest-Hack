import { ArrowLeft, ChevronDown, ImageOff, LoaderCircle, Send, Store, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { availabilityLabel, channelOf, etb, isIllustrative, orderLabel } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import type { OrderStatus } from "../../../shared/types";
import { apiAssetUrl } from "../api";
import { useShared } from "../nav";

export function TopBar({ title, children }: { title: string; children?: ReactNode }) {
  const { back } = useShared();
  return (
    <header className="sticky top-0 z-20 bg-ivory/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-4xl items-center gap-1 px-2 sm:px-4">
        <button type="button" onClick={back} aria-label={t("common.back")} className="grid size-11 shrink-0 place-items-center rounded-control">
          <ArrowLeft size={20} />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{title}</h1>
        {children}
      </div>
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
  return <img src={apiAssetUrl(product.imageUrl)} alt={alt} loading="lazy" className={`bg-forest-tint object-cover ${className}`} />;
}

export function SampleTag({ className = "" }: { className?: string }) {
  return <span className={`rounded-full bg-gold-tint px-2 py-0.5 text-xs font-semibold text-gold ${className}`}>{t("common.sample")}</span>;
}

/** The post a listing came from, or else the seller's own channel. Nothing when the shop has not connected one. */
export function ChannelTag({ product, className = "" }: { product: { sourceUrl?: string | null; shop: { channel?: string | null } }; className?: string }) {
  const post = channelOf(product.sourceUrl);
  const name = post ? t("product.fromChannel", { channel: post }) : product.shop.channel;
  return name ? <Channel name={name} className={className} /> : null;
}

export function Channel({ name, className = "" }: { name: string; className?: string }) {
  return (
    <span className={`flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-[#1c6a96] ${className}`}>
      <Send size={13} className="shrink-0" aria-hidden="true" /> <span className="truncate">{name}</span>
    </span>
  );
}

/** The shop's first letter, so shops are easy to tell apart without a logo. */
export function ShopMark({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-forest text-lg font-bold text-saffron">
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  );
}

/** Who sells it, always named, since many shops list the same thing. */
export function ShopName({ shop, className = "" }: { shop: { name: string; pro?: boolean }; className?: string }) {
  return (
    <span className={`flex min-w-0 items-center gap-1.5 text-[13px] font-medium ${className}`}>
      <Store size={14} className="shrink-0 text-muted" aria-hidden="true" />
      <span className="truncate">{shop.name}</span>
      {shop.pro && <span className="shrink-0 rounded-full bg-saffron px-1.5 text-[11px] leading-[18px] font-bold text-ink">{t("shop.pro")}</span>}
    </span>
  );
}

/** Against the lowest listed price of the same item. Counted by the server, never estimated. */
export function MarketNote({ product, className = "" }: { product: { priceEtb: number; market?: { shops: number; lowestEtb: number } | null }; className?: string }) {
  if (!product.market) return null;
  const { shops, lowestEtb } = product.market;
  const best = product.priceEtb <= lowestEtb;
  return <span className={`block text-[13px] font-medium ${best ? "text-emerald" : "text-gold"} ${className}`}>{best ? t("card.lowest", { n: shops }) : t("card.from", { price: etb(lowestEtb), n: shops })}</span>;
}

export function Availability({ available }: { available: boolean | null }) {
  const color = available === null ? "text-gold" : available ? "text-emerald" : "text-clay";
  return (
    <span className={`flex items-center gap-1.5 text-[13px] font-medium ${color}`}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" /> {availabilityLabel(available)}
    </span>
  );
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: "bg-gold-tint text-gold",
  under_review: "bg-gold-tint text-gold",
  confirmed: "bg-emerald-tint text-emerald",
  rejected: "bg-clay-tint text-clay",
  cancelled: "bg-line text-muted",
};

export function OrderBadge({ status }: { status: OrderStatus }) {
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold ${STATUS_STYLES[status]}`}>{orderLabel(status)}</span>;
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

export function Empty({ icon: Icon, title, text, children }: { icon?: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="animate-rise px-4 py-12 text-center">
      {Icon && (
        <span className="mx-auto mb-4 grid size-16 place-items-center rounded-card bg-forest-tint text-forest">
          <Icon size={28} strokeWidth={1.7} />
        </span>
      )}
      <p className="text-lg font-semibold text-balance">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-[15px] text-pretty text-muted">{text}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

/** One row of choices. Counts sit on the corner, so four long labels still fit a small phone. */
export function Segments<T extends string>({ items, active, onChange }: { items: { id: T; label: string; count?: number }[]; active?: T; onChange: (id: T) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  return (
    <div className="no-scrollbar mt-4 flex gap-1 overflow-x-auto rounded-control bg-line/60 p-1">
      {items.map(({ id, label, count }) => (
        <button
          key={id}
          ref={active === id ? current : undefined}
          type="button"
          aria-current={active === id ? "page" : undefined}
          onClick={() => onChange(id)}
          className={`relative min-h-12 flex-auto shrink-0 rounded-[11px] font-semibold whitespace-nowrap ${items.length > 3 ? "px-1.5 text-[13px]" : "px-3 text-sm"} transition duration-200 ${active === id ? "bg-surface text-forest shadow-card" : "text-muted"}`}
        >
          {label}
          {Boolean(count) && <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-saffron px-1 text-[11px] leading-none text-ink">{count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Slides up from the bottom. Closes on the cross, the back key and a tap outside. */
export function Sheet({ title, text, onClose, children }: { title: string; text?: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
      aria-label={title}
      className="sheet mx-auto mt-auto mb-0 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-surface text-ink backdrop:bg-ink/50 sm:my-auto sm:rounded-[28px]"
    >
      <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold">{title}</h2>
            {text && <p className="mt-0.5 text-sm text-muted">{text}</p>}
          </div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label={t("common.close")} className="-mt-2 -mr-2 grid size-11 shrink-0 place-items-center">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Keeps what most people do not need one tap away. */
export function More({ label, open, children }: { label: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open}>
      <summary className="flex min-h-12 items-center justify-between gap-3 font-semibold text-forest">
        {label} <ChevronDown size={18} className="chevron shrink-0 transition-transform duration-200" />
      </summary>
      {children}
    </details>
  );
}

export function CardSkeletons({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} className="panel overflow-hidden">
          <div className="skeleton aspect-square" />
          <div className="space-y-2 p-3">
            <div className="skeleton h-4 rounded" />
            <div className="skeleton h-4 w-2/3 rounded" />
          </div>
        </div>
      ))}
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
