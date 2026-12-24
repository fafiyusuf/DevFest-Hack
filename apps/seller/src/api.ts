import { demoProducts } from "../../demo-products";
import { t, type Language, type TextKey } from "../../shared/i18n";
import type { Message, OrderStatus, Product as BaseProduct, ThreadProduct, ThreadStatus } from "../../shared/types";

export type Product = BaseProduct & { requests: number; enquiries: number; embeddingStatus?: "pending" | "ready" | "failed" };
export type ProductInput = Pick<
  BaseProduct,
  "name" | "category" | "brand" | "model" | "priceEtb" | "condition" | "available" | "description" | "specs"
>;
export type Shop = {
  id: string;
  name: string;
  location: string | null;
  description: string | null;
  phone: string | null;
  openingHours: string | null;
  deliveryPolicy: string | null;
  paymentPolicy: string | null;
  returnPolicy: string | null;
  agentEnabled: boolean;
  ownerLanguage: Language;
  isSample: boolean;
};
export type Me = { email: string; shop: Shop; aiConfigured: boolean; telegramConnected: boolean; uploadsConfigured: boolean };
export type Order = {
  id: string;
  shopperName: string | null;
  quantity: number;
  priceEtb: number | null;
  message: string | null;
  status: OrderStatus;
  sellerNote: string | null;
  createdAt: string;
  product: Pick<BaseProduct, "id" | "name" | "imageUrl" | "priceEtb" | "available" | "isSample">;
};
export type Thread = {
  id: string;
  status: ThreadStatus;
  escalationReason: string | null;
  shopperName: string | null;
  createdAt: string;
  updatedAt: string;
  product: ThreadProduct;
  messages: Message[];
  summary: string | null;
  runs: Run[];
  escalations: Escalation[];
};
export type Step =
  | { type: "tool"; tool: string; args: unknown; result: unknown; ms: number }
  | { type: "blocked"; reason: string; text: string }
  | { type: "decision"; text: string };
export type Run = { id: string; steps: Step[]; outcome: "replied" | "asked_owner" | "failed"; latencyMs: number; tokens: number; createdAt: string };
export type Escalation = {
  id: string;
  question: string;
  customerText: string;
  reason: string | null;
  status: "open" | "answered" | "closed";
  sellerAnswer: string | null;
  saveState: "none" | "offered" | "saved" | "skipped";
  createdAt: string;
};
export type Knowledge = { id: string; question: string; answer: string; kind: "fact" | "stock"; expiresAt: string | null; product: { id: string; name: string } | null };
export type Stats = {
  products: number;
  stock: { available: number; unavailable: number; unconfirmed: number };
  orders: Partial<Record<OrderStatus, number>>;
  openOrders: number;
  enquiries: number;
  needsSeller: number;
  agent: { answered: number; escalated: number };
  daily: { date: string; orders: number; enquiries: number }[];
  topProducts: (Pick<BaseProduct, "id" | "name" | "imageUrl" | "priceEtb"> & { requests: number; enquiries: number })[];
};
export type AgentReply = { text: string; escalated: boolean; reason: string | null; steps: Step[] };

export const isPreview = new URLSearchParams(window.location.search).has("demo");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// The server explains errors in English for developers. Sellers see these, in their language.
const ERRORS: Record<number, TextKey> = { 400: "s.error.invalid", 404: "error.notFound", 409: "s.error.changed", 429: "error.busy", 503: "s.error.service" };

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api/seller${path}`, {
      method,
      headers: body === undefined || form ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
  } catch (error) {
    throw new Error(t("error.connection"), { cause: error });
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.status === 401 && path !== "/login") window.dispatchEvent(new Event("signed-out"));
  if (!response.ok || data === null) throw new ApiError(response.status, t(path === "/login" && response.status === 401 ? "s.login.wrong" : path === "/login-link" ? "s.login.link" : (ERRORS[response.status] ?? "error.generic")));
  return data;
}

export const api = {
  login: (email: string, password: string) => call("/login", "POST", { email, password }),
  loginWithLink: (token: string) => call("/login-link", "POST", { token }),
  telegramLink: () => call<{ url: string }>("/telegram-link", "POST"),
  logout: () => call("/logout", "POST"),
  me: () => call<Me>("/me"),
  saveShop: (shop: Omit<Shop, "id" | "isSample">) => call<Shop>("/shop", "PUT", shop),
  products: () =>
    isPreview ? Promise.resolve<Product[]>(demoProducts.map((product) => ({ ...product, requests: 0, enquiries: 0 }))) : call<Product[]>("/products"),
  createProduct: (input: ProductInput) => call<BaseProduct>("/products", "POST", input),
  updateProduct: (id: string, input: Partial<ProductInput>) => call<BaseProduct>(`/products/${id}`, "PATCH", input),
  deleteProduct: (id: string) => call<void>(`/products/${id}`, "DELETE"),
  uploadImage: (id: string, file: File) => {
    const form = new FormData();
    form.append("image", file);
    return call<BaseProduct>(`/products/${id}/image`, "POST", form);
  },
  reindex: (id: string) => call<BaseProduct>(`/products/${id}/reindex`, "POST"),
  orders: () => call<Order[]>("/orders"),
  decide: (id: string, status: Exclude<OrderStatus, "pending">, sellerNote?: string | null) =>
    call<Order>(`/orders/${id}`, "PATCH", { status, sellerNote }),
  threads: () => call<Thread[]>("/conversations"),
  reply: (id: string, text: string) => call<Thread>(`/conversations/${id}/messages`, "POST", { text }),
  setThreadStatus: (id: string, status: "seller" | "ai") => call<Thread>(`/conversations/${id}`, "PATCH", { status }),
  answer: (id: string, text: string) => call<Thread>(`/escalations/${id}/answer`, "POST", { text }),
  saveAnswer: (id: string, save: boolean) => call<{ result: "saved" | "skipped" | "price" | "personal" }>(`/escalations/${id}/save`, "POST", { save }),
  knowledge: () => call<Knowledge[]>("/knowledge"),
  forget: (id: string) => call<void>(`/knowledge/${id}`, "DELETE"),
  demand: () => call<{ wanted: string; searches: number }[]>("/demand"),
  testAgent: (question: string, productId: string | null) => call<AgentReply>("/agent/test", "POST", { question, productId }),
  stats: () => call<Stats>("/stats"),
};

export const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : t("error.generic"));
