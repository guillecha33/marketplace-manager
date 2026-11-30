/**
 * GET /api/mobile/categories
 * Categorías que tienen al menos un producto publicado (no draft, no eliminado).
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

  const rows = await db.product.findMany({
    where: { deletedAt: null, status: { not: "DRAFT" } },
    select: { category: true },
    distinct: ["category"],
    orderBy: { category: "asc" },
  });

  const categories = rows
    .map((r) => r.category?.trim())
    .filter((c): c is string => !!c)
    .sort((a, b) => a.localeCompare(b));

  return NextResponse.json({ categories });
}
