-- AlterTable
ALTER TABLE "OrderRequest" ADD COLUMN     "priceEtb" INTEGER,
ADD COLUMN     "sellerNote" TEXT,
ADD COLUMN     "shopperName" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "imagePublicId" TEXT;

-- AlterTable
ALTER TABLE "Shop" ADD COLUMN     "agentEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "deliveryPolicy" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "openingHours" TEXT,
ADD COLUMN     "paymentPolicy" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "returnPolicy" TEXT;

-- CreateTable
CREATE TABLE "Seller" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Seller_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SellerSession" (
    "tokenHash" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerSession_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "telegramUserId" TEXT NOT NULL,
    "shopperName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ai',
    "escalationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "escalated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Seller_email_key" ON "Seller"("email");

-- CreateIndex
CREATE INDEX "SellerSession_sellerId_idx" ON "SellerSession"("sellerId");

-- CreateIndex
CREATE INDEX "Conversation_shopId_updatedAt_idx" ON "Conversation"("shopId", "updatedAt");

-- CreateIndex
CREATE INDEX "Conversation_telegramUserId_updatedAt_idx" ON "Conversation"("telegramUserId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_productId_telegramUserId_key" ON "Conversation"("productId", "telegramUserId");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderRequest_telegramUserId_createdAt_idx" ON "OrderRequest"("telegramUserId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderRequest_productId_status_idx" ON "OrderRequest"("productId", "status");

-- CreateIndex
CREATE INDEX "Product_shopId_archivedAt_idx" ON "Product"("shopId", "archivedAt");

-- CreateIndex
CREATE INDEX "Product_category_priceEtb_idx" ON "Product"("category", "priceEtb");

-- AddForeignKey
ALTER TABLE "Seller" ADD CONSTRAINT "Seller_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerSession" ADD CONSTRAINT "SellerSession_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Seller"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Value checks. Prisma cannot express these in the schema.
ALTER TABLE "Product" ADD CONSTRAINT "Product_priceEtb_check" CHECK ("priceEtb" >= 0);
ALTER TABLE "OrderRequest" ADD CONSTRAINT "OrderRequest_quantity_check" CHECK ("quantity" > 0);
ALTER TABLE "OrderRequest" ADD CONSTRAINT "OrderRequest_status_check" CHECK ("status" IN ('pending', 'under_review', 'confirmed', 'rejected', 'cancelled'));
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_status_check" CHECK ("status" IN ('ai', 'needs_seller', 'seller'));
ALTER TABLE "Message" ADD CONSTRAINT "Message_role_check" CHECK ("role" IN ('shopper', 'agent', 'seller', 'system'));
