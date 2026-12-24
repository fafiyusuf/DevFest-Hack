import type { OrderStatus, Specs } from "./types";

export const etb = (amount: number) => `${amount.toLocaleString("en-US")} ETB`;

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const SPEC_LABELS: Record<string, string> = { cpu: "Processor", ramGb: "Memory (RAM)", storageGb: "Storage" };

export const specLabel = (key: string) => SPEC_LABELS[key] ?? capitalize(key);

export function specValue(key: string, value: string | number | undefined) {
  if (value === undefined || value === "") return "Not listed";
  return key.endsWith("Gb") ? `${value} GB` : String(value);
}

/** Known specifications first, then anything else the seller added. */
export const specEntries = (specs: Specs) => {
  const known = Object.keys(SPEC_LABELS).filter((key) => key in specs);
  return [...known, ...Object.keys(specs).filter((key) => !(key in SPEC_LABELS))].map((key) => [key, specs[key]] as const);
};

export const shortSpecs = (specs: Specs) =>
  [specs.cpu, specs.ramGb && `${specs.ramGb} GB RAM`, specs.storageGb && `${specs.storageGb} GB`].filter(Boolean).join(" · ");

export const ORDER_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  under_review: "Under review",
  confirmed: "Confirmed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const availabilityLabel = (available: boolean | null) =>
  available === null ? "Stock not confirmed" : available ? "Available" : "Unavailable";

/** The sample photos are generated and do not show the listed model. */
export const isIllustrative = (imageUrl: string | null) => Boolean(imageUrl?.startsWith("/api/sample-images/"));

export function timeAgo(iso: string) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
