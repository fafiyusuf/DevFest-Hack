// Creates a real (not sample) shop and its first seller account:
//   npm run create-seller -w api -- "Shop name" seller@example.com
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/identity.js";

const prisma = new PrismaClient();

async function main() {
  const [name, rawEmail] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();
  if (!name?.trim() || !email?.includes("@")) throw new Error('Usage: npm run create-seller -w api -- "Shop name" seller@example.com');
  if (await prisma.seller.findUnique({ where: { email } })) throw new Error("A seller with this email already exists");

  const password = crypto.randomBytes(12).toString("base64url");
  await prisma.shop.create({
    data: { name: name.trim(), sellers: { create: { email, passwordHash: await hashPassword(password) } } },
  });
  console.log(`Created "${name.trim()}". Sign in as ${email} with this password: ${password}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
