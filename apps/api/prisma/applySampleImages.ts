import { PrismaClient } from "@prisma/client";
import { sampleImageUrl } from "./sampleImages.js";

const prisma = new PrismaClient();

async function main() {
  const products = await prisma.product.findMany({
    where: { isSample: true },
    select: { id: true, model: true },
  });

  for (const product of products) {
    await prisma.product.update({
      where: { id: product.id },
      data: { imageUrl: sampleImageUrl(product.model ?? "") },
    });
  }
  console.log(`Added illustrative images to ${products.length} sample products.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
