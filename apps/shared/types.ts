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
