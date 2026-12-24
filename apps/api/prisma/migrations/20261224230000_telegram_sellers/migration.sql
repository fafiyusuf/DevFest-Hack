-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "origin" TEXT NOT NULL DEFAULT 'manual';

-- CreateTable
CREATE TABLE "ShopMember" (
    "telegramUserId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'owner',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopMember_pkey" PRIMARY KEY ("telegramUserId")
);

-- CreateTable
CREATE TABLE "ShopChannel" (
    "shopId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopChannel_pkey" PRIMARY KEY ("shopId")
);

-- CreateTable
CREATE TABLE "ImportCandidate" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "photoFileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'review',
    "sourceUrl" TEXT NOT NULL,
    "productId" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopMember_shopId_idx" ON "ShopMember"("shopId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopChannel_channelId_key" ON "ShopChannel"("channelId");

-- CreateIndex
CREATE INDEX "ImportCandidate_shopId_status_idx" ON "ImportCandidate"("shopId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ImportCandidate_channelId_messageId_key" ON "ImportCandidate"("channelId", "messageId");

-- AddForeignKey
ALTER TABLE "ShopMember" ADD CONSTRAINT "ShopMember_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopChannel" ADD CONSTRAINT "ShopChannel_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportCandidate" ADD CONSTRAINT "ImportCandidate_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportCandidate" ADD CONSTRAINT "ImportCandidate_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Existing listings were last confirmed when they were last saved.
UPDATE "Product" SET "confirmedAt" = "updatedAt";
-- Owners already connected through the bot can now run the same shop from the Mini App.
INSERT INTO "ShopMember" ("telegramUserId", "shopId") SELECT "ownerTelegramId", "id" FROM "Shop" WHERE "ownerTelegramId" IS NOT NULL;
