import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { backfill, buildSearchText } from "../src/ai/indexing.js";
import { uploadProductImage } from "../src/cloudinary.js";
import { prisma } from "../src/db.js";
import { productInput } from "../src/products.js";

const email = process.env.CATALOGUE_SELLER_EMAIL?.trim().toLowerCase();
const path = process.argv[2] ?? fileURLToPath(new URL("./catalogue-products.json", import.meta.url));
if (!email) throw new Error("Set CATALOGUE_SELLER_EMAIL to the account that owns the shop.");

const missingImages: Record<string, string> = {
  "USB-C 20W Wall Charger": "charger.png",
  "10,000 mAh Power Bank": "power-bank.png",
};

async function main() {
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!Array.isArray(raw)) throw new Error("The catalogue must be a JSON array.");
  const entries = raw.map((entry, index) => {
    const data = productInput.parse(entry);
    const imageUrl = typeof entry.imageUrl === "string" && entry.imageUrl !== "null" ? entry.imageUrl : null;
    if (imageUrl && new URL(imageUrl).protocol !== "https:") throw new Error(`Product ${index + 1} needs an HTTPS image URL.`);
    if (!imageUrl && !missingImages[data.name]) throw new Error(`Product ${index + 1} has no image: ${data.name}`);
    return { data, imageUrl };
  });

  const seller = await prisma.seller.findUnique({ where: { email }, select: { shopId: true } });
  if (!seller) throw new Error("Seller account was not found.");
  const existing = new Set(
    (await prisma.product.findMany({ where: { shopId: seller.shopId, archivedAt: null }, select: { name: true } })).map((row) => row.name),
  );
  const pending = entries.filter(({ data }) => !existing.has(data.name));
  const rows = [];
  for (const { data, imageUrl: suppliedImageUrl } of pending) {
    let imageUrl = suppliedImageUrl;
    let imagePublicId: string | undefined;
    if (!imageUrl) {
      const filename = missingImages[data.name];
      const file = await readFile(fileURLToPath(new URL(`./catalogue-images/${filename}`, import.meta.url)));
      const upload = await uploadProductImage(file, seller.shopId);
      imageUrl = upload.url;
      imagePublicId = upload.publicId;
    }
    rows.push({
      ...data,
      shopId: seller.shopId,
      imageUrl,
      imagePublicId,
      isSample: false,
      origin: "manual",
      searchText: buildSearchText(data),
    });
  }
  if (rows.length) await prisma.product.createMany({ data: rows });
  console.log(`Imported ${rows.length} products; skipped ${entries.length - rows.length} already in this shop.`);
  try {
    const result = await backfill();
    console.log(`Indexed ${result.products} products for search.`);
  } catch (error) {
    console.log(`Keyword search is ready; vector indexing can be retried later: ${(error as Error).message.slice(0, 120)}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
