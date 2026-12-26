-- CreateTable: cola de publicaciones
CREATE TABLE "publish_queue" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "draftId" TEXT,
    "platform" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "scheduledAt" TIMESTAMP(3),
    "notes" TEXT NOT NULL DEFAULT '',
    "lastError" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "resultUrl" TEXT,
    "listingId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "publish_queue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "publish_queue_status_idx" ON "publish_queue"("status");
CREATE INDEX "publish_queue_platform_idx" ON "publish_queue"("platform");
CREATE INDEX "publish_queue_scheduledAt_idx" ON "publish_queue"("scheduledAt");

-- AddForeignKey
ALTER TABLE "publish_queue" ADD CONSTRAINT "publish_queue_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "publish_queue" ADD CONSTRAINT "publish_queue_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "listing_drafts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "publish_queue" ADD CONSTRAINT "publish_queue_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
