/**
 * GET /api/mobile/seasons
 * Temporadas que tienen al menos un producto publicado (no draft, no eliminado).
 * Parámetros opcionales:
 *   category — filtrar por categoría antes de devolver temporadas
 *
 * Solo devuelve temporadas con valor no vacío (productos sin temporada asignada
 * no aparecen aquí — quedan pendientes de clasificación manual).
 * Autenticación: Bearer token
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { extractBearerToken, hashToken } from "@/lib/mobile-auth";

async function authenticateMobile(request: NextRequest) {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token) return null;
  const tokenHash = hashToken(token);
  return db.mobileDevice.findFirst({
    where: { tokenHash, revokedAt: null },
    select: { id: true },
  });
}

export async function GET(request: NextRequest) {
  const device = await authenticateMobile(request);
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category")?.trim() ?? "";

  const rows = await db.product.findMany({
    where: {
      deletedAt: null,
      status: { not: "DRAFT" },
      season: { not: "" },
      ...(category
        ? { category: { equals: category, mode: "insensitive" as const } }
        : {}),
    },
    select: { season: true },
    distinct: ["season"],
    orderBy: { season: "asc" },
  });

  const seasons = rows
    .map((r) => r.season?.trim())
    .filter((s): s is string => !!s)
    .sort((a, b) => a.localeCompare(b));

  return NextResponse.json({ seasons });
}
