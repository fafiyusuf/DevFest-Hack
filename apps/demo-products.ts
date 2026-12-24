import type { Product } from "./shared/types";

// Local checkpoint preview. These records never replace the Neon seed.
const laptop = { category: "Laptop", description: null, isSample: true };

export const demoProducts: (Product & { shop: { id: string; name: string } })[] = [
  { ...laptop, id: "demo-1", name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 45000, condition: "used", specs: { cpu: "Core i5", ramGb: 16, storageGb: 512 }, available: true, imageUrl: "/api/sample-images/business.webp", shop: { id: "demo-a", name: "Sample Shop A" } },
  { ...laptop, id: "demo-2", name: "Dell Latitude 5420", brand: "Dell", model: "Latitude 5420", priceEtb: 38000, condition: "used", specs: { cpu: "Core i5", ramGb: 8, storageGb: 256 }, available: null, imageUrl: "/api/sample-images/business.webp", shop: { id: "demo-b", name: "Sample Shop B" } },
  { ...laptop, id: "demo-3", name: "HP EliteBook 840 G8", brand: "HP", model: "EliteBook 840 G8", priceEtb: 55000, condition: "refurbished", specs: { cpu: "Core i7", ramGb: 16, storageGb: 512 }, available: true, imageUrl: "/api/sample-images/business.webp", shop: { id: "demo-c", name: "Sample Shop C" } },
  { ...laptop, id: "demo-4", name: "Apple MacBook Air M1", brand: "Apple", model: "MacBook Air M1", priceEtb: 68000, condition: "used", specs: { cpu: "Apple M1", ramGb: 8, storageGb: 256 }, available: null, imageUrl: "/api/sample-images/slim.webp", shop: { id: "demo-a", name: "Sample Shop A" } },
];
