// Embeds every product and saved answer that has no current embedding: npm run embed -w api
import { backfill } from "../src/ai/indexing.js";
import { prisma } from "../src/db.js";

backfill()
  .then((done) => console.log(`Embedded ${done.products} products and ${done.knowledge} saved answers.`))
  .catch((error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
