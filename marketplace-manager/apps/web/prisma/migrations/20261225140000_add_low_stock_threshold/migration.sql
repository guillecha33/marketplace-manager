-- AlterTable: agregar umbral de stock bajo
ALTER TABLE "products" ADD COLUMN "lowStockThreshold" INTEGER NOT NULL DEFAULT 3;
