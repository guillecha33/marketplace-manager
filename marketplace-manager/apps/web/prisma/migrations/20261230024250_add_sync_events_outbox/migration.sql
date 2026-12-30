-- AlterTable
ALTER TABLE "products" ADD COLUMN     "syncVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "sync_events" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manager',
    "originEventId" TEXT,
    "productVersion" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "lastError" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sync_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sync_events_status_nextRetryAt_idx" ON "sync_events"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "sync_events_productId_createdAt_idx" ON "sync_events"("productId", "createdAt");

-- AddForeignKey
ALTER TABLE "sync_events" ADD CONSTRAINT "sync_events_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
