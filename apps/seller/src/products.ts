import { demoProducts } from "../../demo-products";

export type Product = {
  id: string;
  name: string;
  priceEtb: number;
  condition: string;
  available: boolean | null;
  imageUrl: string | null;
  isSample: boolean;
  shop: { name: string };
};

export async function getProducts(signal: AbortSignal): Promise<Product[]> {
  if (new URLSearchParams(window.location.search).has("demo")) return demoProducts;
  const response = await fetch("/api/products", { signal });
  if (!response.ok) throw new Error("Could not load products");
  return response.json() as Promise<Product[]>;
}

