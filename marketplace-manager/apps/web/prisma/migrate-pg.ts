/**
 * Migración de datos: SQLite (dev) → PostgreSQL (publicador_dev)
 *
 * Pre-requisitos:
 *   1. PostgreSQL corriendo (docker compose up -d)
 *   2. Migraciones aplicadas: pnpm exec prisma migrate deploy
 *   3. Cliente SQLite generado:
 *        pnpm exec prisma generate --schema prisma/schema.sqlite.prisma
 *
 * Ejecutar desde apps/web/:
 *   DATABASE_URL="postgresql://postgres:dev@localhost:5432/publicador_dev" \
 *   DATABASE_URL_SQLITE="file:./prisma/dev.db" \
 *   pnpm exec tsx prisma/migrate-pg.ts
 *
 * Idempotente — usa upsert, puede ejecutarse varias veces sin duplicar datos.
 */

import { PrismaClient } from "@prisma/client";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaClient: SqliteClient } = require("../node_modules/.prisma/client-sqlite");

const pg = new PrismaClient();
const sqlite = new SqliteClient({
  datasources: { db: { url: process.env.DATABASE_URL_SQLITE } },
});

type Count = { sqlite: number; pg: number; match: boolean };
const report: Record<string, Count> = {};

async function migrateTable<T extends { id: string }>(
  name: string,
  findMany: () => Promise<T[]>,
  upsertFn: (row: T) => Promise<unknown>
) {
  let rows: T[];
  try {
    rows = await findMany();
  } catch (e) {
    // La tabla puede no existir en el SQLite si fue añadida en una migración posterior
    // al último snapshot. Tratar como 0 registros.
    const code = (e as { code?: string }).code;
    if (code === "P2021") {
      console.log(`⚠️  ${name.padEnd(16)} tabla no existe en SQLite — omitida`);
      report[name] = { sqlite: 0, pg: 0, match: true };
      return;
    }
    throw e;
  }

  let ok = 0;
  for (const row of rows) {
    try {
      await upsertFn(row);
      ok++;
    } catch (e) {
      console.error(
        `[${name}] Error en fila ${row.id}:`,
        e instanceof Error ? e.message : e
      );
    }
  }

  // Obtener conteo en PG usando la clave del modelo en camelCase
  const modelKey = name.charAt(0).toLowerCase() + name.slice(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pgCount: number = await (pg as any)[modelKey]?.count?.() ?? -1;
  report[name] = { sqlite: rows.length, pg: pgCount, match: rows.length === pgCount };
  const icon = report[name].match ? "✅" : "❌";
  console.log(`${icon} ${name.padEnd(16)} SQLite=${rows.length}  PG=${pgCount}  OK=${ok}`);
}

async function main() {
  console.log("🚀 Migración SQLite → PostgreSQL\n");
  console.log("   SQLite:", process.env.DATABASE_URL_SQLITE ?? "(no seteado)");
  console.log("   PG:    ", process.env.DATABASE_URL ?? "(no seteado)");
  console.log("");

  // Paso 1: tablas sin dependencias
  await migrateTable(
    "Template",
    () => sqlite.template.findMany(),
    (r: Record<string, unknown>) => pg.template.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.template.create>[0]["data"] })
  );

  await migrateTable(
    "Group",
    () => sqlite.group.findMany(),
    (r: Record<string, unknown>) => pg.group.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.group.create>[0]["data"] })
  );

  await migrateTable(
    "User",
    () => sqlite.user.findMany(),
    (r: Record<string, unknown>) => pg.user.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.user.create>[0]["data"] })
  );

  await migrateTable(
    "Product",
    () => sqlite.product.findMany(),
    ({ images: _i, variants: _v, listings: _l, drafts: _d, syncQueue: _s, ...r }: Record<string, unknown>) =>
      pg.product.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.product.create>[0]["data"] })
  );

  // Paso 2: tablas que dependen de Product
  await migrateTable(
    "ProductImage",
    () => sqlite.productImage.findMany(),
    (r: Record<string, unknown>) => pg.productImage.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.productImage.create>[0]["data"] })
  );

  await migrateTable(
    "ProductVariant",
    () => sqlite.productVariant.findMany(),
    (r: Record<string, unknown>) => pg.productVariant.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.productVariant.create>[0]["data"] })
  );

  await migrateTable(
    "SyncQueue",
    () => sqlite.syncQueue.findMany(),
    ({ product: _, ...r }: Record<string, unknown>) =>
      pg.syncQueue.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.syncQueue.create>[0]["data"] })
  );

  await migrateTable(
    "ListingDraft",
    () => sqlite.listingDraft.findMany(),
    ({ product: _, template: __, listings: ___, ...r }: Record<string, unknown>) =>
      pg.listingDraft.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.listingDraft.create>[0]["data"] })
  );

  // Paso 3: Listing (depende de Product + ListingDraft)
  await migrateTable(
    "Listing",
    () => sqlite.listing.findMany(),
    ({ product: _, draft: __, groups: ___, ...r }: Record<string, unknown>) =>
      pg.listing.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.listing.create>[0]["data"] })
  );

  // Paso 4: relaciones
  await migrateTable(
    "ListingGroup",
    () => sqlite.listingGroup.findMany(),
    ({ listing: _, group: __, ...r }: Record<string, unknown>) =>
      pg.listingGroup.upsert({ where: { id: r.id as string }, update: r, create: r as Parameters<typeof pg.listingGroup.create>[0]["data"] })
  );

  // Informe final
  console.log("\n📊 Informe de migración:");
  const allOk = Object.values(report).every((r) => r.match);
  for (const [table, counts] of Object.entries(report)) {
    const icon = counts.match ? "✅" : "❌";
    console.log(`  ${icon} ${table.padEnd(16)} SQLite=${counts.sqlite}  PG=${counts.pg}`);
  }

  if (allOk) {
    console.log("\n✅ Migración completada — todos los conteos coinciden.");
  } else {
    console.log("\n❌ Algunos conteos no coinciden. Revisar los errores anteriores.");
    process.exit(1);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await sqlite.$disconnect(); await pg.$disconnect(); });
