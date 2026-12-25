import type { Language } from "./i18n";

export type Specs = Record<string, string | number>;

export type Product = {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  model: string | null;
  priceEtb: number;
  condition: string;
  specs: Specs;
  description: string | null;
  imageUrl: string | null;
  available: boolean | null;
  isSample: boolean;
  updatedAt?: string;
  /** When the seller last stood by the price and stock. */
  confirmedAt?: string;
  /** The public channel post it was published from. */
  sourceUrl?: string | null;
  /** Only the seller of the product ever gets this. */
  minPriceEtb?: number | null;
};

export type OrderStatus = "pending" | "under_review" | "confirmed" | "rejected" | "cancelled";
export type ThreadStatus = "ai" | "needs_seller" | "seller";

export type Message = {
  id: string;
  role: "shopper" | "agent" | "seller" | "system";
  text: string;
  escalated: boolean;
  createdAt: string;
};

export type ThreadProduct = Pick<Product, "id" | "name" | "priceEtb" | "imageUrl" | "available" | "isSample"> & {
  archivedAt: string | null;
};

export type ProductInput = Pick<
  Product,
  "name" | "category" | "brand" | "model" | "priceEtb" | "condition" | "available" | "description" | "specs" | "minPriceEtb"
>;

/** What a seller sees of their own shop. */
export type SellerShop = {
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
  /** Gebeya Pro. Null when the free trial was never used. */
  proUntil: string | null;
};

export type SellerOrder = {
  id: string;
  shopperName: string | null;
  quantity: number;
  priceEtb: number | null;
  /** Set when the agent agreed to less than this. */
  listedPriceEtb: number | null;
  message: string | null;
  status: OrderStatus;
  sellerNote: string | null;
  createdAt: string;
  product: Pick<Product, "id" | "name" | "imageUrl" | "priceEtb" | "available" | "isSample">;
};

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

export type SellerThread = {
  id: string;
  status: ThreadStatus;
  escalationReason: string | null;
  shopperName: string | null;
  createdAt: string;
  updatedAt: string;
  product: ThreadProduct;
  messages: Message[];
  escalations: Escalation[];
};
