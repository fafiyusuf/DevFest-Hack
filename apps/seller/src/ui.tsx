import { Alert, Button, Spin } from "antd";
import { ImageOff } from "lucide-react";
import type { ReactNode } from "react";
import { isIllustrative, ORDER_LABELS } from "../../shared/format";
import type { OrderStatus, ThreadStatus } from "../../shared/types";

export function PageHeader({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {text && <p className="mt-0.5 max-w-2xl text-muted">{text}</p>}
      </div>
      {children}
    </header>
  );
}

export function Thumb({ product, className = "h-12 w-16" }: { product: { name: string; imageUrl: string | null }; className?: string }) {
  if (!product.imageUrl) {
    return (
      <span className={`grid shrink-0 place-items-center rounded-control bg-forest-tint text-muted ${className}`} role="img" aria-label="No photo">
        <ImageOff size={18} />
      </span>
    );
  }
  const alt = isIllustrative(product.imageUrl) ? `Illustrative image for ${product.name}` : product.name;
  return <img src={product.imageUrl} alt={alt} className={`shrink-0 rounded-control object-cover ${className}`} />;
}

const tag = "inline-block whitespace-nowrap rounded px-2 py-0.5 text-[13px] font-semibold";

export const SampleTag = () => <span className={`${tag} bg-gold-tint text-gold`}>Sample data</span>;

const ORDER_STYLES: Record<OrderStatus, string> = {
  pending: "bg-gold-tint text-gold",
  under_review: "bg-gold-tint text-gold",
  confirmed: "bg-emerald-tint text-emerald",
  rejected: "bg-clay-tint text-clay",
  cancelled: "bg-line text-muted",
};
export const OrderTag = ({ status }: { status: OrderStatus }) => <span className={`${tag} ${ORDER_STYLES[status]}`}>{ORDER_LABELS[status]}</span>;

const THREADS: Record<ThreadStatus, [string, string]> = {
  needs_seller: ["Needs you", "bg-gold-tint text-gold"],
  seller: ["You are replying", "bg-forest-tint text-forest"],
  ai: ["AI agent", "bg-emerald-tint text-emerald"],
};
export const ThreadTag = ({ status }: { status: ThreadStatus }) => <span className={`${tag} ${THREADS[status][1]}`}>{THREADS[status][0]}</span>;

export function StockTag({ available }: { available: boolean | null }) {
  const style = available === null ? "bg-gold-tint text-gold" : available ? "bg-emerald-tint text-emerald" : "bg-clay-tint text-clay";
  return <span className={`${tag} ${style}`}>{available === null ? "Not confirmed" : available ? "Available" : "Unavailable"}</span>;
}

/** Shared loading and error states. Children render only once data has arrived. */
export function Loaded<T>({ from, children }: { from: { data?: T; error?: string; reload: () => void }; children: (data: T) => ReactNode }) {
  if (from.data !== undefined) return children(from.data);
  if (from.error) return <Alert type="error" showIcon title={from.error} action={<Button onClick={from.reload}>Try again</Button>} />;
  return (
    <div className="grid place-items-center py-24" role="status" aria-label="Loading">
      <Spin />
    </div>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-muted">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
