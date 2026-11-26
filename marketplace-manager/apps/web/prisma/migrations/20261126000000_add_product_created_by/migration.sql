-- AlterTable: registrar qué usuario creó cada producto.
-- Campo nullable para compatibilidad con productos existentes (creados antes de esta versión).
ALTER TABLE "products" ADD COLUMN "createdById" TEXT REFERENCES "users"("id") ON DELETE SET NULL;
