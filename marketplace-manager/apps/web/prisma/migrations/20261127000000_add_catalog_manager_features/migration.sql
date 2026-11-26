-- CATALOG_MANAGER features:
-- 1. Borrado lógico reversible en productos (deletedAt).
-- 2. Tabla de auditoría para cambios de precio, inventario, eliminaciones y publicaciones.
--
-- Ambas operaciones son aditivas y no destructivas.
-- La columna deletedAt es nullable: productos existentes siguen activos (NULL = no eliminado).
-- La tabla product_audit_logs se crea vacía; los registros anteriores no tienen historial.

-- ── 1. Borrado lógico en productos ────────────────────────────────────────────
ALTER TABLE "products" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- ── 2. Tabla de auditoría ─────────────────────────────────────────────────────
CREATE TABLE "product_audit_logs" (
  "id"        TEXT         NOT NULL,
  "productId" TEXT         NOT NULL,
  "userId"    TEXT,
  "action"    TEXT         NOT NULL,
  "oldValue"  TEXT,
  "newValue"  TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "product_audit_logs_productId_idx" ON "product_audit_logs"("productId");
CREATE INDEX "product_audit_logs_userId_idx"    ON "product_audit_logs"("userId");

ALTER TABLE "product_audit_logs"
  ADD CONSTRAINT "product_audit_logs_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_audit_logs"
  ADD CONSTRAINT "product_audit_logs_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
