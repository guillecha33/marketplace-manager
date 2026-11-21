/**
 * Crea (o actualiza) el usuario administrador del Publicador.
 * Uso: npx ts-node --compiler-options '{"module":"CommonJS"}' prisma/seed-admin.ts
 *
 * Variables de entorno requeridas (o valores por defecto para desarrollo):
 *   ADMIN_EMAIL    — correo del admin  (default: admin@disfracesmary.com)
 *   ADMIN_PASSWORD — contraseña inicial (default: Marketplace2024!)
 *   ADMIN_NAME     — nombre visible     (default: Administrador)
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email    = process.env.ADMIN_EMAIL    ?? "admin@disfracesmary.com";
  const password = process.env.ADMIN_PASSWORD ?? "Marketplace2024!";
  const name     = process.env.ADMIN_NAME     ?? "Administrador";

  const passwordHash = await hash(password, 12);

  const user = await prisma.user.upsert({
    where:  { email },
    update: { passwordHash, name },
    create: { email, name, passwordHash, role: "ADMIN" },
  });

  console.log(`✅ Usuario admin listo: ${user.email} (id: ${user.id})`);
  console.log("⚠️  Cambia la contraseña por defecto antes de producción.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
