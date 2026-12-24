import { demoProducts } from "../../demo-products";
import type { Message, OrderStatus, Product as BaseProduct, ThreadProduct, ThreadStatus } from "../../shared/types";
import { chosenLanguage, t, type Language, type TextKey } from "../../shared/i18n";
import { initData } from "./telegram";

export type Product = BaseProduct & { shop: { id: string; name: string; location?: string | null } };
export type Shop = { id: string; name: string; location: string | null; description: string | null; isSample: boolean; productCount: number };
export type PriceRange = {
  productId: string;
  name: string;
  count: number;
  shopCount: number;
  isSample: boolean;
  lowest: number;
  highest: number;
  median: number;
};
export type Insights = {
  minimumListings: number;
  count: number;
  shopCount: number;
  stats: { lowest: number; highest: number; median: number } | null;
  match: "same_condition" | "any_condition";
  confidence: "none" | "limited" | "good";
  oldest: string | null;
  newest: string | null;
  includesSample: boolean;
  listings: { id: string; priceEtb: number; condition: string; shopName: string; sourceUrl: string | null; updatedAt: string }[];
};
export type Recommendation = { product: Product; reason: string | null; tradeOff: string | null; overBudget: boolean };
export type AssistantAnswer = {
  mode: "ai" | "fallback";
  reply: string;
  recommendations: Recommendation[];
  followUps: string[];
  relaxed: string[];
  closest: boolean;
  maxPriceEtb: number | null;
};
export type Order = {
  id: string;
  quantity: number;
  priceEtb: number | null;
  message: string | null;
  status: OrderStatus;
  sellerNote: string | null;
  createdAt: string;
  product: Pick<Product, "id" | "name" | "imageUrl" | "isSample"> & { shop: { id: string; name: string } };
};
export type Thread = {
  id: string;
  status: ThreadStatus;
  updatedAt: string;
  product: ThreadProduct;
  shop: { id: string; name: string };
  messages: Message[];
};
export type Explanation = { summary: string; specs: { label: string; meaning: string }[] };
export type Comparison = { summary: string; bestFor: { productId: string; text: string }[] };

export const isPreview = new URLSearchParams(window.location.search).has("demo");

/** A stable id for this browser, used only when the server allows demo shoppers. */
function demoShopperId() {
  const stored = localStorage.getItem("demo-shopper");
  if (stored) return stored;
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const id = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("demo-shopper", id);
  return id;
}

// In dev, Vite proxies /api to VITE_API_URL so calls stay same-origin (no CORS, works over tunnels).
const API_ORIGIN = import.meta.env.DEV
  ? ""
  : (import.meta.env.VITE_API_URL ?? "").trim().replace(/\/+$/, "").replace(/\/api$/, "");

/** Resolves backend-relative /api/... asset URLs against VITE_API_URL when built for another origin. */
export const apiAssetUrl = (url: string) => (url.startsWith("/api/") ? `${API_ORIGIN}${url}` : url);

// The server explains errors in English for developers. People see these, in their language.
const ERRORS: Record<number, TextKey> = { 401: "error.signIn", 404: "error.notFound", 409: "error.duplicateOrder", 429: "error.busy", 503: "error.ai" };

async function call<T>(path: string, options: { body?: unknown; method?: string; signal?: AbortSignal } = {}): Promise<T> {
  if (isPreview) throw new Error(t("error.preview"));
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: {
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(initData ? { Authorization: `tma ${initData}` } : { "X-Demo-Shopper": demoShopperId() }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(t("error.connection"), { cause: error });
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || data === null) throw new Error(t(ERRORS[response.status] ?? "error.generic"));
  return data;
}

const id = encodeURIComponent;
const shownLanguage = () => document.documentElement.lang as Language;

export const api = {
  config: () => (isPreview ? Promise.resolve({ demoShopper: false }) : call<{ demoShopper: boolean }>("/config")),
  products: () => (isPreview ? Promise.resolve<Product[]>(demoProducts) : call<Product[]>("/products")),
  shops: () => (isPreview ? Promise.resolve<Shop[]>([]) : call<Shop[]>("/shops")),
  priceRanges: () => (isPreview ? Promise.resolve<PriceRange[]>([]) : call<PriceRange[]>("/price-ranges")),
  product: (productId: string) => {
    const preview = demoProducts.find((product) => product.id === productId);
    return isPreview && preview ? Promise.resolve<Product>(preview) : call<Product>(`/products/${id(productId)}`);
  },
  insights: (productId: string) => call<Insights>(`/products/${id(productId)}/insights`),
  explain: (productId: string) => call<Explanation>(`/products/${id(productId)}/explain`, { body: { language: shownLanguage() } }),
  compare: (productIds: string[], need: string | null) => call<Comparison>("/compare", { body: { productIds, need, language: shownLanguage() } }),
  assistant: (body: { message: string; history: { role: "shopper" | "assistant"; text: string }[]; shownProductIds: string[] }) =>
    call<AssistantAnswer>("/assistant", { body: { ...body, language: chosenLanguage() } }),
  me: () => call<{ language: Language | null }>("/me"),
  saveLanguage: (language: Language) => call<{ language: Language }>("/me", { method: "PUT", body: { language } }),
  orders: () => call<Order[]>("/orders"),
  createOrder: (body: { productId: string; quantity: number; message: string | null }) => call<Order>("/orders", { body }),
  cancelOrder: (orderId: string) => call<Order>(`/orders/${id(orderId)}/cancel`, { method: "POST" }),
  threads: () => call<Thread[]>("/conversations"),
  thread: (threadId: string) => call<Thread>(`/conversations/${id(threadId)}`),
  ask: (productId: string, text: string) => call<Thread>("/conversations", { body: { productId, text } }),
  sendMessage: (threadId: string, text: string) => call<Thread>(`/conversations/${id(threadId)}/messages`, { body: { text } }),
};
