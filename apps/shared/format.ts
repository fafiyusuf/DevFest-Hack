import { t, type TextKey } from "./i18n";
import type { OrderStatus, Specs } from "./types";

export const etb = (amount: number) => `${amount.toLocaleString("en-US")} ETB`;

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const SPEC_LABELS: Record<string, TextKey> = { cpu: "field.cpu", ramGb: "field.ram", storageGb: "field.storage" };

export const specLabel = (key: string) => (key in SPEC_LABELS ? t(SPEC_LABELS[key]) : capitalize(key));

export function specValue(key: string, value: string | number | undefined) {
  if (value === undefined || value === "") return t("common.notListed");
  return key.endsWith("Gb") ? `${value} GB` : String(value);
}

/** Known specifications first, then anything else the seller added. */
export const specEntries = (specs: Specs) => {
  const known = Object.keys(SPEC_LABELS).filter((key) => key in specs);
  return [...known, ...Object.keys(specs).filter((key) => !(key in SPEC_LABELS))].map((key) => [key, specs[key]] as const);
};

export const shortSpecs = (specs: Specs) =>
  [specs.cpu, specs.ramGb && `${specs.ramGb} GB RAM`, specs.storageGb && `${specs.storageGb} GB`].filter(Boolean).join(" · ");

export const orderLabel = (status: OrderStatus) => t(`order.${status}`);

const CONDITIONS = ["new", "used", "refurbished"] as const;
export function conditionLabel(condition: string) {
  const known = CONDITIONS.find((item) => item === condition.toLowerCase());
  return known ? t(`condition.${known}`) : capitalize(condition);
}

export const availabilityLabel = (available: boolean | null) =>
  t(available === null ? "stock.unknown" : available ? "stock.yes" : "stock.no");

/** The sample photos are generated and do not show the listed model. */
export const isIllustrative = (imageUrl: string | null) => Boolean(imageUrl?.startsWith("/api/sample-images/"));

export function timeAgo(iso: string) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return t("time.now");
  if (minutes < 60) return t("time.minutes", { n: minutes });
  if (minutes < 24 * 60) return t("time.hours", { n: Math.floor(minutes / 60) });
  return shortDate(iso);
}

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Addis_Ababa" });

export const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Addis_Ababa" });

/** "@shop" for a product that was published from a post in that public Telegram channel. */
export const channelOf = (sourceUrl: string | null | undefined) => {
  const name = sourceUrl?.match(/^https:\/\/t\.me\/([A-Za-z]\w{3,31})\/\d+$/)?.[1];
  return name ? `@${name}` : null;
};
