import { demoProducts } from "../../demo-products";

export type Product = {
  id: string;
  name: string;
  priceEtb: number;
  condition: string;
  imageUrl: string | null;
  isSample: boolean;
  shop: { name: string };
};

export async function getProducts(query: string, signal: AbortSignal): Promise<Product[]> {
  if (new URLSearchParams(window.location.search).has("demo")) {
    return demoProducts.filter((product) => product.name.toLowerCase().includes(query.trim().toLowerCase()));
  }
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  const response = await fetch(`/api/products${params.size ? `?${params}` : ""}`, { signal });
  if (!response.ok) throw new Error("Could not load products");
  return response.json() as Promise<Product[]>;
}

