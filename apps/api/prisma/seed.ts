import { PrismaClient, type Shop } from "@prisma/client";
import { sampleImageUrl } from "./sampleImages.js";

const prisma = new PrismaClient();

const laptops = [
  { shop: 0, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 45000, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 1, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 47000, condition: "refurbished", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: null },
  { shop: 2, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 49000, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 0, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 52000, condition: "refurbished", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: false },
  { shop: 1, name: "Dell Latitude 5420", brand: "Dell", model: "Latitude 5420", priceEtb: 38000, condition: "used", specs: { ramGb: 8, storageGb: 256, cpu: "Core i5" }, available: true },
  { shop: 2, name: "HP EliteBook 840 G8", brand: "HP", model: "EliteBook 840 G8", priceEtb: 55000, condition: "refurbished", specs: { ramGb: 16, storageGb: 512, cpu: "Core i7" }, available: null },
  { shop: 0, name: "Acer Aspire 5", brand: "Acer", model: "Aspire 5", priceEtb: 33000, condition: "new", specs: { ramGb: 8, storageGb: 256, cpu: "Ryzen 5" }, available: true },
  { shop: 1, name: "ASUS VivoBook 15", brand: "ASUS", model: "VivoBook 15", priceEtb: 42000, condition: "new", specs: { ramGb: 8, cpu: "Core i5" }, available: true },
  { shop: 2, name: "Apple MacBook Air M1", brand: "Apple", model: "MacBook Air M1", priceEtb: 68000, condition: "used", specs: { ramGb: 8, storageGb: 256, cpu: "Apple M1" }, available: null },
  { shop: 0, name: "Dell Inspiron 15", brand: "Dell", model: "Inspiron 15", priceEtb: 36000, condition: "used", specs: { storageGb: 512, cpu: "Core i3" }, available: false },
  { shop: 1, name: "HP Pavilion 14", brand: "HP", model: "Pavilion 14", priceEtb: 61000, condition: "new", specs: { ramGb: 16, storageGb: 512, cpu: "Ryzen 7" }, available: true },
  { shop: 2, name: "Lenovo IdeaPad 3", brand: "Lenovo", model: "IdeaPad 3", priceEtb: 30000, condition: "refurbished", specs: { ramGb: 8 }, available: null },
] as const;

async function main() {
  await prisma.orderRequest.deleteMany();
  await prisma.product.deleteMany();
  await prisma.shop.deleteMany();

  const shops: Shop[] = [];
  for (const name of ["Sample Shop A", "Sample Shop B", "Sample Shop C"]) {
    shops.push(await prisma.shop.create({ data: { name, isSample: true } }));
  }

  await prisma.product.createMany({
    data: laptops.map(({ shop, ...laptop }) => ({
      ...laptop,
      shopId: shops[shop].id,
      category: "Laptop",
      imageUrl: sampleImageUrl(laptop.model),
      isSample: true,
    })),
  });

  console.log(`Seeded ${shops.length} sample shops and ${laptops.length} sample laptops.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
