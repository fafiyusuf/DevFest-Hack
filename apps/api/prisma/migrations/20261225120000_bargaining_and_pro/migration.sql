-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "offerAt" TIMESTAMP(3),
ADD COLUMN     "offerEtb" INTEGER,
ADD COLUMN     "offerListedEtb" INTEGER,
ADD COLUMN     "offerRounds" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "OrderRequest" ADD COLUMN     "listedPriceEtb" INTEGER;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "minPriceEtb" INTEGER;

-- AlterTable
ALTER TABLE "Shop" ADD COLUMN     "proUntil" TIMESTAMP(3);
