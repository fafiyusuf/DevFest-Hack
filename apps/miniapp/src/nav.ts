import { createContext, useContext } from "react";
import type { ImportCandidate, Product, Recommendation, SellerProduct } from "./api";
import type { SavedSearch } from "./searches";

export type ActivityTab = "searches" | "messages" | "requests";

export type SellTab = "products" | "orders" | "questions" | "channel";

export type View =
  | { name: "home" }
  | { name: "assistant" }
  | { name: "activity"; tab?: ActivityTab }
  | { name: "product"; id: string }
  | { name: "shop"; id: string }
  | { name: "compare" }
  | { name: "thread"; id: string }
  | { name: "ask"; product: Product }
  | { name: "sell"; tab?: SellTab }
  | { name: "sellShop" }
  /** A new product, an edit, or a channel post to publish. */
  | { name: "sellProduct"; product?: SellerProduct; post?: ImportCandidate }
  | { name: "sellThread"; id: string };

export type ChatEntry =
  | { role: "shopper"; text: string }
  | { role: "assistant"; text: string; mode: "ai" | "fallback"; recommendations: Recommendation[]; followUps: string[]; closest: boolean; maxPriceEtb?: number | null };

export type Shared = {
  go: (view: View) => void;
  replace: (view: View) => void;
  back: () => void;
  /** True when the server can identify this shopper, so requests and messages work. */
  canOrder: boolean;
  compared: Product[];
  toggleCompare: (product: Product) => void;
  setCompared: (products: Product[]) => void;
  chat: ChatEntry[];
  thinking: boolean;
  chatError: string;
  /** `fresh` starts a new search instead of continuing the open one. */
  sendToAssistant: (text: string, fresh?: boolean) => void;
  searches: SavedSearch[];
  /** Opens a saved search, or an empty one. */
  openSearch: (id: string | null) => void;
};

export const SharedContext = createContext<Shared | null>(null);

export function useShared() {
  const value = useContext(SharedContext);
  if (!value) throw new Error("SharedContext is missing");
  return value;
}

export const MAX_COMPARED = 3;
