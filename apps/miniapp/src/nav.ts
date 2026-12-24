import { createContext, useContext } from "react";
import type { Recommendation, Product } from "./api";

export type View =
  | { name: "home" }
  | { name: "assistant" }
  | { name: "activity"; tab?: "requests" | "messages" }
  | { name: "product"; id: string }
  | { name: "compare" }
  | { name: "thread"; id: string }
  | { name: "ask"; product: Product };

export type ChatEntry =
  | { role: "shopper"; text: string }
  | { role: "assistant"; text: string; mode: "ai" | "fallback"; recommendations: Recommendation[]; followUps: string[]; closest: boolean };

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
  sendToAssistant: (text: string) => void;
};

export const SharedContext = createContext<Shared | null>(null);

export function useShared() {
  const value = useContext(SharedContext);
  if (!value) throw new Error("SharedContext is missing");
  return value;
}

export const MAX_COMPARED = 3;
