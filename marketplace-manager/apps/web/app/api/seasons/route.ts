/**
 * GET /api/seasons
 * Temporadas distintas usadas en productos no eliminados.
 * Autenticación: sesión web (NextAuth).
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const rows = await db.product.findMany({
    where: { deletedAt: null, season: { not: "" } },
    select: { season: true },
    distinct: ["season"],
    orderBy: { season: "asc" },
  });

  const seasons = rows
    .map((r) => r.season.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  return NextResponse.json({ seasons });
}
