/**
 * Script de backfill para el campo `season` en la tabla products.
 *
 * INSTRUCCIONES:
 *   1. Revisa el output ANTES de ejecutar con --dry-run
 *   2. Ejecuta en un entorno de staging primero
 *   3. Para producción: revisa manualmente los productos en UNCLASSIFIED
 *      y asígnales temporada desde el Manager antes o después del backfill
 *
 * Uso:
 *   npx tsx prisma/backfill-seasons.ts --dry-run   # solo muestra cambios
 *   npx tsx prisma/backfill-seasons.ts             # aplica cambios
 *
 * NO EJECUTAR DIRECTAMENTE EN PRODUCCIÓN SIN REVISIÓN PREVIA.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry-run");

// Reglas de inferencia — misma lógica que product-service.ts buildSku()
// Se evalúan en orden; la primera que coincide gana.
const SEASON_RULES: Array<{ season: string; keywords: string[] }> = [
  { season: "Halloween",      keywords: ["halloween", "terror", "muertos", "catrina", "bruja", "zombie", "vampiro", "calavera"] },
  { season: "Navidad",        keywords: ["navidad", "navideño", "christmas", "santa", "noel", "reno", "elfo"] },
  { season: "Día de Muertos", keywords: ["día de muertos", "dia de muertos"] },
  { season: "Carnaval",       keywords: ["carnaval"] },
  { season: "Primavera",      keywords: ["primavera"] },
  { season: "Verano",         keywords: ["verano"] },
];

function inferSeason(title: string, description: string): string | null {
  const text = (title + " " + description).toLowerCase();
  for (const rule of SEASON_RULES) {
    if (rule.keywords.some((kw) => text.includes(kw))) {
      return rule.season;
    }
  }
  return null;
}

async function main() {
  const products = await db.product.findMany({
    where: { season: "", deletedAt: null },
    select: { id: true, title: true, description: true, sku: true },
  });

  console.log(`\nTotal productos sin temporada: ${products.length}`);
  if (DRY_RUN) console.log("MODO DRY-RUN — no se aplicarán cambios\n");

  const classified: Array<{ id: string; title: string; season: string }> = [];
  const unclassified: Array<{ id: string; title: string; sku: string }> = [];

  for (const p of products) {
    const season = inferSeason(p.title, p.description);
    if (season) {
      classified.push({ id: p.id, title: p.title, season });
    } else {
      unclassified.push({ id: p.id, title: p.title, sku: p.sku });
    }
  }

  console.log(`\n=== CLASIFICADOS (${classified.length}) ===`);
  for (const p of classified) {
    console.log(`  [${p.season}] ${p.title}`);
  }

  console.log(`\n=== SIN CLASIFICAR - requieren revisión manual (${unclassified.length}) ===`);
  for (const p of unclassified) {
    console.log(`  [${p.sku}] ${p.title}`);
  }

  if (!DRY_RUN && classified.length > 0) {
    console.log("\nAplicando backfill...");
    for (const p of classified) {
      await db.product.update({
        where: { id: p.id },
        data: { season: p.season },
      });
    }
    console.log(`✓ ${classified.length} productos actualizados.`);
    console.log(`⚠ ${unclassified.length} productos sin temporada — asignar manualmente desde el Manager.`);
  }

  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  db.$disconnect();
  process.exit(1);
});
