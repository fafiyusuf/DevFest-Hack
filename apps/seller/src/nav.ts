import { createContext, useContext } from "react";
import type { Me, Shop } from "./api";

export const PAGES = ["overview", "products", "import", "enquiries", "orders", "agent", "analytics", "settings"] as const;
export type Page = (typeof PAGES)[number];

/** Pages are addressed as #orders or #enquiries/<id>, so reload and the back button work. */
export function readHash(): { page: Page; id: string | null } {
  const [page, id] = window.location.hash.slice(1).split("/");
  return { page: PAGES.find((item) => item === page) ?? "overview", id: id || null };
}

export const href = (page: Page, id?: string) => `#${page}${id ? `/${id}` : ""}`;

export type Session = Me & { updateShop: (shop: Shop) => void; refreshCounts: () => void };
export const SessionContext = createContext<Session | null>(null);

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("SessionContext is missing");
  return value;
}
