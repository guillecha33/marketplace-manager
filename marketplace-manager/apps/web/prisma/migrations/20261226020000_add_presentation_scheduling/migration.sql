-- AlterTable: agregar programación de horarios a presentaciones
ALTER TABLE "presentations" ADD COLUMN "season" TEXT;
ALTER TABLE "presentations" ADD COLUMN "startTime" TEXT;
ALTER TABLE "presentations" ADD COLUMN "endTime" TEXT;
ALTER TABLE "presentations" ADD COLUMN "activeDays" TEXT;
ALTER TABLE "presentations" ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 0;
