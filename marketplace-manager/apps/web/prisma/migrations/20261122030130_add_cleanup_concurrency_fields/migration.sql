-- AlterTable
ALTER TABLE "pending_storage_cleanups" ADD COLUMN     "claimedAt" TIMESTAMP(3),
ADD COLUMN     "nextRetryAt" TIMESTAMP(3);
