/**
 * Crea (o actualiza) el usuario administrador del Publicador.
 *
 * Uso:
 *   ADMIN_EMAIL=admin@tu-dominio.com \
 *   ADMIN_PASSWORD=contraseña-segura \
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' prisma/seed-admin.ts
 *
 * Variables de entorno REQUERIDAS (sin valor por defecto):
 *   ADMIN_EMAIL    — correo del administrador
 *   ADMIN_PASSWORD — contraseña (mínimo 12 caracteres)
 *
 * Variable opcional:
 *   ADMIN_NAME     — nombre visible (default: "Administrador")
 *
 * IMPORTANTE: ejecutar solo en staging/producción, nunca en CI.
 * No commitear las variables de entorno al repositorio.
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email    = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const name     = process.env.ADMIN_NAME ?? "Administrador";

  if (!email) {
    console.error("❌ Error: La variable de entorno ADMIN_EMAIL es requerida.");
    process.exit(1);
  }

  if (!password) {
    console.error("❌ Error: La variable de entorno ADMIN_PASSWORD es requerida.");
    console.error("   Genera una contraseña segura con: openssl rand -base64 24");
    process.exit(1);
  }

  if (password.length < 12) {
    console.error("❌ Error: ADMIN_PASSWORD debe tener al menos 12 caracteres.");
    process.exit(1);
  }

  const passwordHash = await hash(password, 12);

  const user = await prisma.user.upsert({
    where:  { email },
    update: { passwordHash, name },
    create: { email, name, passwordHash, role: "ADMIN" },
  });

  console.log(`✅ Usuario admin listo: ${user.email} (id: ${user.id})`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
