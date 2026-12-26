-- AlterTable: agregar platform a templates
ALTER TABLE "templates" ADD COLUMN "platform" TEXT NOT NULL DEFAULT 'general';

-- CreateIndex
CREATE INDEX "templates_platform_idx" ON "templates"("platform");

-- AlterTable: agregar platform a listing_drafts
ALTER TABLE "listing_drafts" ADD COLUMN "platform" TEXT NOT NULL DEFAULT 'facebook';

-- CreateIndex
CREATE INDEX "listing_drafts_platform_idx" ON "listing_drafts"("platform");

-- AlterTable: agregar platform y externalUrl a listings
ALTER TABLE "listings" ADD COLUMN "platform" TEXT NOT NULL DEFAULT 'facebook';
ALTER TABLE "listings" ADD COLUMN "externalUrl" TEXT;

-- CreateIndex
CREATE INDEX "listings_platform_idx" ON "listings"("platform");
