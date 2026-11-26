/**
 * Script de migración de datos: SQLite → PostgreSQL schema marketplace_test
 *
 * Uso:
 *   DATABASE_URL="file:./dev.db" \
 *   DATABASE_URL_TEST="postgresql://marketplace_staging:staging_pass_local_only@localhost:5432/disfraces_mary?schema=marketplace_test" \
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' prisma/migrate-sqlite-to-pg.ts
 *
 * Este script es idempotente: usa upsert, puede ejecutarse varias veces.
 */
import { PrismaClient as SqliteClient } from "@prisma/client";

// Cliente SQLite (usa DATABASE_URL del entorno)
const sqlite = new SqliteClient();

// Cliente PostgreSQL (usa DATABASE_URL_TEST del entorno)
// Generado con output="../node_modules/.prisma/client-test" en schema.test.prisma
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaClient: PgClient } = require("../node_modules/.prisma/client-test");
const pg = new PgClient({ datasources: { db: { url: process.env.DATABASE_URL_TEST } } });

type Count = { sqlite: number; pg: number; match: boolean };
const report: Record<string, Count> = {};

async function migrateTable<T extends { id: string }>(
  name: string,
  findMany: () => Promise<T[]>,
  upsertFn: (row: T) => Promise<unknown>
) {
  const rows = await findMany();
  let ok = 0;
  for (const row of rows) {
    try {
      await upsertFn(row);
      ok++;
    } catch (e) {
      console.error(`[${name}] Error en fila ${row.id}:`, e instanceof Error ? e.message : e);
    }
  }

  const pgCount = await pg[name.charAt(0).toLowerCase() + name.slice(1)]?.count?.() ?? -1;
  report[name] = { sqlite: rows.length, pg: pgCount, match: rows.length === pgCount };
  console.log(`${report[name].match ? "✅" : "❌"} ${name}: SQLite=${rows.length} PG=${pgCount}`);
}

async function main() {
  console.log("🚀 Iniciando migración SQLite → PostgreSQL\n");

  // ── Paso 1: tablas sin dependencias ──────────────────────────────────────────

  await migrateTable(
    "template",
    () => sqlite.template.findMany(),
    (r) => pg.template.upsert({ where: { id: r.id }, update: r, create: r })
  );

  await migrateTable(
    "group",
    () => sqlite.group.findMany(),
    (r) => pg.group.upsert({ where: { id: r.id }, update: r, create: r })
  );

  await migrateTable(
    "user",
    () => sqlite.user.findMany(),
    (r) => pg.user.upsert({ where: { id: r.id }, update: r, create: r })
  );

  await migrateTable(
    "product",
    () => sqlite.product.findMany(),
    ({ images, variants, listings, drafts, syncQueue, ...r }: Record<string, unknown>) =>
      pg.product.upsert({ where: { id: r.id }, update: r, create: r })
  );

  // ── Paso 2: tablas que dependen de product ────────────────────────────────────

  await migrateTable(
    "productImage",
    () => sqlite.productImage.findMany(),
    (r) => pg.productImage.upsert({ where: { id: r.id }, update: r, create: r })
  );

  await migrateTable(
    "productVariant",
    () => sqlite.productVariant.findMany(),
    (r) => pg.productVariant.upsert({ where: { id: r.id }, update: r, create: r })
  );

  await migrateTable(
    "syncQueue",
    () => sqlite.syncQueue.findMany(),
    ({ product: _, ...r }: Record<string, unknown>) =>
      pg.syncQueue.upsert({ where: { id: r.id }, update: r, create: r })
  );

  await migrateTable(
    "listingDraft",
    () => sqlite.listingDraft.findMany(),
    ({ product: _, template: __, listings: ___, ...r }: Record<string, unknown>) =>
      pg.listingDraft.upsert({ where: { id: r.id }, update: r, create: r })
  );

  // ── Paso 3: listings (depende de product + listingDraft) ──────────────────────

  await migrateTable(
    "listing",
    () => sqlite.listing.findMany(),
    ({ product: _, draft: __, groups: ___, ...r }: Record<string, unknown>) =>
      pg.listing.upsert({ where: { id: r.id }, update: r, create: r })
  );

  // ── Paso 4: relaciones ────────────────────────────────────────────────────────

  await migrateTable(
    "listingGroup",
    () => sqlite.listingGroup.findMany(),
    ({ listing: _, group: __, ...r }: Record<string, unknown>) =>
      pg.listingGroup.upsert({ where: { id: r.id }, update: r, create: r })
  );

  // ── Informe final ─────────────────────────────────────────────────────────────
  console.log("\n📊 Informe de migración:");
  const allOk = Object.values(report).every((r) => r.match);
  for (const [table, counts] of Object.entries(report)) {
    const icon = counts.match ? "✅" : "❌";
    console.log(`  ${icon} ${table.padEnd(16)} SQLite=${counts.sqlite} PG=${counts.pg}`);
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
