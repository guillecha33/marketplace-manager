-- AlterTable: agregar campo condition al modelo Product
-- Campo: condition (new | used) con default "new"
-- No destructivo: todos los registros existentes quedan como "new"
ALTER TABLE "products" ADD COLUMN "condition" TEXT NOT NULL DEFAULT 'new';
