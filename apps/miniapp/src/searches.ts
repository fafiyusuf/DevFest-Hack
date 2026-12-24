import type { Product, Recommendation } from "./api";
import type { ChatEntry } from "./nav";
import { userId } from "./telegram";

export type SavedSearch = { id: string; updatedAt: string; chat: ChatEntry[] };

const LIMIT = 20;
const RESUME_MS = 12 * 60 * 60 * 1000;
// Kept on this device only: the server logs searches without knowing who made them.
const KEY = `gebeya-searches:${userId ?? "browser"}`;

export function loadSearches(): SavedSearch[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? (saved as SavedSearch[]).filter((item) => item?.id && Array.isArray(item.chat) && item.chat.length) : [];
  } catch {
    return [];
  }
}

export function saveSearches(searches: SavedSearch[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(searches));
  } catch {
    // Private mode or a full disk: searches last until the app closes.
  }
}

/** Adds to a search, or starts it, and moves it to the top. */
export function addEntry(searches: SavedSearch[], id: string, entry: ChatEntry): SavedSearch[] {
  const chat = searches.find((item) => item.id === id)?.chat ?? [];
  return [{ id, updatedAt: new Date().toISOString(), chat: [...chat, entry] }, ...searches.filter((item) => item.id !== id)].slice(0, LIMIT);
}

/** After a refresh, a recent search is still open. */
export const resumable = (searches: SavedSearch[]) => (searches[0] && Date.now() - Date.parse(searches[0].updatedAt) < RESUME_MS ? searches[0].id : null);

/** A saved result shows today's price and stock, or disappears if the listing is gone. */
export function refresh(items: Recommendation[], maxPriceEtb: number | null | undefined, current: Product[] | undefined): Recommendation[] {
  if (!current) return items;
  return items.flatMap((item) => {
    const now = current.find((product) => product.id === item.product.id);
    if (!now) return [];
    if (Date.parse(now.updatedAt ?? "") <= Date.parse(item.product.updatedAt ?? "")) return [item];
    // The explanation may quote the old price, so it goes when the price changed.
    const samePrice = now.priceEtb === item.product.priceEtb;
    return [{
      product: now,
      reason: samePrice ? item.reason : null,
      tradeOff: samePrice ? item.tradeOff : null,
      overBudget: samePrice ? item.overBudget : maxPriceEtb != null && now.priceEtb > maxPriceEtb,
    }];
  });
}
