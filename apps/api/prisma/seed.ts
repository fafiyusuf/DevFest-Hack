import crypto from "node:crypto";
import { PrismaClient, type Shop } from "@prisma/client";
import { backfill } from "../src/ai/indexing.js";
import { hashPassword } from "../src/identity.js";
import { sampleImageUrl } from "./sampleImages.js";

const prisma = new PrismaClient();

const laptops = [
  { shop: 0, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 45000, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 1, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 47000, condition: "refurbished", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: null },
  { shop: 2, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 49000, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 0, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 52000, condition: "refurbished", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: false },
  // Enough used T14s for a price check with more than five comparable listings.
  { shop: 1, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 44000, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 2, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 46500, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: null },
  { shop: 1, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 48000, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 0, name: "Lenovo ThinkPad T14", brand: "Lenovo", model: "ThinkPad T14", priceEtb: 47500, condition: "used", specs: { ramGb: 16, storageGb: 512, cpu: "Core i5" }, available: true },
  { shop: 1, name: "Dell Latitude 5420", brand: "Dell", model: "Latitude 5420", priceEtb: 38000, condition: "used", specs: { ramGb: 8, storageGb: 256, cpu: "Core i5" }, available: true },
  { shop: 2, name: "HP EliteBook 840 G8", brand: "HP", model: "EliteBook 840 G8", priceEtb: 55000, condition: "refurbished", specs: { ramGb: 16, storageGb: 512, cpu: "Core i7" }, available: null },
  { shop: 0, name: "Acer Aspire 5", brand: "Acer", model: "Aspire 5", priceEtb: 33000, condition: "new", specs: { ramGb: 8, storageGb: 256, cpu: "Ryzen 5" }, available: true },
  { shop: 1, name: "ASUS VivoBook 15", brand: "ASUS", model: "VivoBook 15", priceEtb: 42000, condition: "new", specs: { ramGb: 8, cpu: "Core i5" }, available: true },
  { shop: 2, name: "Apple MacBook Air M1", brand: "Apple", model: "MacBook Air M1", priceEtb: 68000, condition: "used", specs: { ramGb: 8, storageGb: 256, cpu: "Apple M1" }, available: null },
  { shop: 0, name: "Dell Inspiron 15", brand: "Dell", model: "Inspiron 15", priceEtb: 36000, condition: "used", specs: { storageGb: 512, cpu: "Core i3" }, available: false },
  { shop: 1, name: "HP Pavilion 14", brand: "HP", model: "Pavilion 14", priceEtb: 61000, condition: "new", specs: { ramGb: 16, storageGb: 512, cpu: "Ryzen 7" }, available: true },
  { shop: 2, name: "Lenovo IdeaPad 3", brand: "Lenovo", model: "IdeaPad 3", priceEtb: 30000, condition: "refurbished", specs: { ramGb: 8 }, available: null },
] as const;

// Policies differ on purpose. Shop A can answer most questions, while Shop C leaves
// delivery and returns empty, so its AI agent has to ask the seller.
const sampleShops = [
  {
    name: "Sample Shop A",
    location: "Sample address, Bole, Addis Ababa",
    description: "Fictional demo shop with new and refurbished laptops.",
    openingHours: "Monday to Saturday, 9:00 to 18:00",
    deliveryPolicy: "Delivery inside Addis Ababa costs 200 ETB and takes 2 days. Pickup from the shop is free.",
    paymentPolicy: "Payment is arranged directly with the shop after a request is confirmed. Cash or bank transfer.",
    returnPolicy: "A faulty laptop can be returned within 7 days with its receipt.",
  },
  {
    name: "Sample Shop B",
    location: "Sample address, Piassa, Addis Ababa",
    description: "Fictional demo shop with business and student laptops.",
    openingHours: "Every day, 10:00 to 19:00",
    deliveryPolicy: "Pickup from the shop only.",
    paymentPolicy: "Payment is made at the shop on pickup.",
    returnPolicy: null,
  },
  {
    name: "Sample Shop C",
    location: "Sample address, Mexico, Addis Ababa",
    description: "Fictional demo shop with used laptops.",
    openingHours: "Monday to Friday, 9:00 to 17:00",
    deliveryPolicy: null,
    paymentPolicy: null,
    returnPolicy: null,
  },
];

async function main() {
  // Only sample shops are replaced. Real shops and their records are left alone.
  const inSampleShop = { shop: { isSample: true } };
  await prisma.conversation.deleteMany({ where: inSampleShop });
  await prisma.orderRequest.deleteMany({ where: { product: inSampleShop } });
  await prisma.product.deleteMany({ where: inSampleShop });
  await prisma.shop.deleteMany({ where: { isSample: true } });

  const password = process.env.SEED_SELLER_PASSWORD || crypto.randomBytes(9).toString("base64url");
  const passwordHash = await hashPassword(password);
  const shops: Shop[] = [];
  for (const [index, shop] of sampleShops.entries()) {
    const email = `seller-${"abc"[index]}@example.com`;
    shops.push(await prisma.shop.create({ data: { ...shop, isSample: true, sellers: { create: { email, passwordHash } } } }));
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
  await backfill()
    .then((done) => console.log(`Embedded ${done.products} products for search.`))
    .catch((error: Error) => console.log(`Not embedded: ${error.message}. Run "npm run embed -w api" later.`));
  console.log("Seller sign-ins: seller-a@example.com, seller-b@example.com, seller-c@example.com");
  console.log(process.env.SEED_SELLER_PASSWORD ? "Password: the value of SEED_SELLER_PASSWORD" : `Password for this seed: ${password}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
