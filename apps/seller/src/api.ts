import { demoProducts } from "../../demo-products";
import type { Message, OrderStatus, Product as BaseProduct, ThreadProduct, ThreadStatus } from "../../shared/types";

export type Product = BaseProduct & { requests: number; enquiries: number };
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
  isSample: boolean;
};
export type Me = { email: string; shop: Shop; aiConfigured: boolean; uploadsConfigured: boolean };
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
};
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
export type AgentReply = { text: string; escalated: boolean; reason: string | null };

export const isPreview = new URLSearchParams(window.location.search).has("demo");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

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
    throw new Error("No connection. Check your internet and try again.", { cause: error });
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.status === 401 && path !== "/login") window.dispatchEvent(new Event("signed-out"));
  if (!response.ok || data === null) throw new ApiError(response.status, data?.error ?? "Something went wrong. Please try again.");
  return data;
}

export const api = {
  login: (email: string, password: string) => call("/login", "POST", { email, password }),
  logout: () => call("/logout", "POST"),
  me: () => call<Me>("/me"),
  saveShop: (shop: Omit<Shop, "id" | "isSample">) => call<Shop>("/shop", "PUT", shop),
  products: () =>
    isPreview ? Promise.resolve(demoProducts.map((product) => ({ ...product, requests: 0, enquiries: 0 }))) : call<Product[]>("/products"),
  createProduct: (input: ProductInput) => call<BaseProduct>("/products", "POST", input),
  updateProduct: (id: string, input: Partial<ProductInput>) => call<BaseProduct>(`/products/${id}`, "PATCH", input),
  deleteProduct: (id: string) => call<void>(`/products/${id}`, "DELETE"),
  uploadImage: (id: string, file: File) => {
    const form = new FormData();
    form.append("image", file);
    return call<BaseProduct>(`/products/${id}/image`, "POST", form);
  },
  orders: () => call<Order[]>("/orders"),
  decide: (id: string, status: Exclude<OrderStatus, "pending">, sellerNote?: string | null) =>
    call<Order>(`/orders/${id}`, "PATCH", { status, sellerNote }),
  threads: () => call<Thread[]>("/conversations"),
  reply: (id: string, text: string) => call<Thread>(`/conversations/${id}/messages`, "POST", { text }),
  setThreadStatus: (id: string, status: "seller" | "ai") => call<Thread>(`/conversations/${id}`, "PATCH", { status }),
  testAgent: (question: string, productId: string | null) => call<AgentReply>("/agent/test", "POST", { question, productId }),
  stats: () => call<Stats>("/stats"),
};

export const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : "Something went wrong");
