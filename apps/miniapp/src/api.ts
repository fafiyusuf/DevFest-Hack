import { demoProducts } from "../../demo-products";
import type { Message, OrderStatus, Product as BaseProduct, ProductInput, SellerOrder, SellerShop, SellerThread, ThreadProduct, ThreadStatus } from "../../shared/types";
import { chosenLanguage, t, type Language, type TextKey } from "../../shared/i18n";
import { initData } from "./telegram";

export type Product = BaseProduct & { shop: { id: string; name: string; location?: string | null; pro?: boolean; /** "@name" of the Telegram channel the shop connected. */ channel?: string | null };
  /** The same item in the same condition, when at least two shops list it. */
  market?: { shops: number; lowestEtb: number } | null;
  /** What the shop's agent offered this shopper. */
  yourPriceEtb?: number | null;
};
export type Shop = { id: string; name: string; location: string | null; description: string | null; isSample: boolean; pro: boolean; channel: string | null; productCount: number };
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
  minimumShops: number;
  count: number;
  shopCount: number;
  stats: { lowest: number; highest: number; median: number } | null;
  match: "same_condition" | "any_condition";
  confidence: "none" | "limited" | "good";
  oldest: string | null;
  newest: string | null;
  includesSample: boolean;
  listings: { id: string; priceEtb: number; condition: string; shopName: string; channel: string | null; sourceUrl: string | null; confirmedAt: string }[];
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
  yourPriceEtb?: number | null;
};
export type SellerProduct = BaseProduct & { requests: number; enquiries: number };
export type Merchant =
  | { shop: null; botUsername: string | null }
  | {
      shop: SellerShop;
      role: "owner" | "staff";
      /** The dashboard sign-in, or null when none was set. */
      email: string | null;
      channel: { username: string; title: string; connectedAt: string } | null;
      imports: number;
      uploadsConfigured: boolean;
      botUsername: string | null;
    };
export type Account = { email: string; password: string };
export type NewShop = Pick<SellerShop, "name" | "location" | "phone" | "openingHours" | "deliveryPolicy" | "paymentPolicy" | "returnPolicy" | "ownerLanguage"> & { account: Account };
/** A channel post waiting for the seller. A field the post does not state is null. */
export type ImportCandidate = {
  id: string;
  text: string;
  fields: Partial<Omit<ProductInput, "specs"> & { cpu: string | null; ramGb: number | null; storageGb: number | null }> & { isProduct?: boolean };
  status: "review" | "changed";
  sourceUrl: string;
  productId: string | null;
  observedAt: string;
  hasPhoto: boolean;
  alreadyListed: { id: string; name: string; priceEtb: number } | null;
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

type Options = { body?: unknown; method?: string; signal?: AbortSignal; errors?: Record<number, TextKey> };

async function call<T>(path: string, options: Options = {}): Promise<T> {
  if (isPreview) throw new Error(t("error.preview"));
  const form = options.body instanceof FormData ? options.body : undefined;
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: {
        ...(options.body === undefined || form ? {} : { "Content-Type": "application/json" }),
        ...(initData ? { Authorization: `tma ${initData}` } : { "X-Demo-Shopper": demoShopperId() }),
      },
      body: options.body === undefined ? undefined : form ? form : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(t("error.connection"), { cause: error });
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || data === null) throw new Error(t(options.errors?.[response.status] ?? ERRORS[response.status] ?? "error.generic"));
  return data;
}

const id = encodeURIComponent;
const shownLanguage = () => document.documentElement.lang as Language;

export const api = {
  config: () => (isPreview ? Promise.resolve({ demoShopper: false }) : call<{ demoShopper: boolean }>("/config")),
  products: () => (isPreview ? Promise.resolve<Product[]>(demoProducts) : call<Product[]>("/products")),
  shops: () => (isPreview ? Promise.resolve<Shop[]>([]) : call<Shop[]>("/shops")),
  shopProducts: (shopId: string) => (isPreview ? Promise.resolve<Product[]>(demoProducts.filter((product) => product.shop.id === shopId)) : call<Product[]>(`/products?shopId=${id(shopId)}`)),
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

const SELLER_ERRORS: Record<number, TextKey> = { 400: "s.error.invalid", 409: "s.error.changed", 503: "s.error.service" };
const sell = <T>(path: string, options: Options = {}) => call<T>(path, { ...options, errors: { ...SELLER_ERRORS, ...options.errors } });

/** Selling from inside Telegram. The server finds the shop from the signed account, so no shop is ever named here. */
export const merchant = {
  me: () => sell<Merchant>("/merchant/me"),
  openShop: (body: NewShop) => sell<SellerShop>("/merchant/shops", { body, errors: { 409: "sell.oneShop", 422: "sell.emailTaken" } }),
  saveAccount: (body: Account) => sell<{ email: string }>("/merchant/account", { method: "PUT", body, errors: { 400: "sell.accountCheck", 422: "sell.emailTaken" } }),
  dashboardLink: () => sell<{ url: string }>("/merchant/dashboard-link", { method: "POST", errors: { 503: "bot.noAddress" } }),
  saveShop: (body: SellerShop) => sell<SellerShop>("/seller/shop", { method: "PUT", body }),
  startPro: () => sell<SellerShop>("/seller/pro", { method: "POST", errors: { 422: "pro.needProduct" } }),
  products: () => sell<SellerProduct[]>("/seller/products"),
  createProduct: (body: ProductInput) => sell<BaseProduct>("/seller/products", { body }),
  updateProduct: (productId: string, body: ProductInput) => sell<BaseProduct>(`/seller/products/${id(productId)}`, { method: "PATCH", body }),
  confirmProduct: (productId: string) => sell<BaseProduct>(`/seller/products/${id(productId)}/confirm`, { method: "POST" }),
  deleteProduct: (productId: string) => sell<void>(`/seller/products/${id(productId)}`, { method: "DELETE" }),
  uploadPhoto: (productId: string, file: File) => {
    const body = new FormData();
    body.append("image", file);
    return sell<BaseProduct>(`/seller/products/${id(productId)}/image`, { method: "POST", body, errors: { 400: "s.prod.photoHint" } });
  },
  orders: () => sell<SellerOrder[]>("/seller/orders"),
  decide: (orderId: string, status: "confirmed" | "rejected" | "cancelled", sellerNote: string | null) =>
    sell<SellerOrder>(`/seller/orders/${id(orderId)}`, { method: "PATCH", body: { status, sellerNote } }),
  threads: () => sell<SellerThread[]>("/seller/conversations"),
  reply: (threadId: string, text: string) => sell<SellerThread>(`/seller/conversations/${id(threadId)}/messages`, { body: { text } }),
  handBack: (threadId: string) => sell<SellerThread>(`/seller/conversations/${id(threadId)}`, { method: "PATCH", body: { status: "ai" } }),
  answer: (questionId: string, text: string) => sell<SellerThread>(`/seller/escalations/${id(questionId)}/answer`, { body: { text } }),
  saveAnswer: (questionId: string, save: boolean) =>
    sell<{ result: "saved" | "skipped" | "price" | "personal" }>(`/seller/escalations/${id(questionId)}/save`, { body: { save } }),
  connectChannel: (username: string) =>
    sell<{ username: string }>("/merchant/channel", {
      body: { username },
      errors: { 400: "sell.channelName", 403: "sell.channelAdmin", 404: "sell.channelMissing", 409: "sell.channelBot", 422: "sell.channelTaken" },
    }),
  disconnectChannel: () => sell<void>("/merchant/channel", { method: "DELETE" }),
  imports: () => sell<ImportCandidate[]>("/merchant/imports"),
  publishImport: (importId: string, body: ProductInput & { usePhoto: boolean }) =>
    sell<BaseProduct>(`/merchant/imports/${id(importId)}/publish`, { body, errors: { 403: "sell.channelAdmin" } }),
  dismissImport: (importId: string) => sell<void>(`/merchant/imports/${id(importId)}/dismiss`, { method: "POST" }),
};
