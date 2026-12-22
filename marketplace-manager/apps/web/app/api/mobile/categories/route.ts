/**
 * GET /api/mobile/categories
 * Categorías que tienen al menos un producto publicado (no draft, no eliminado).
 * Autenticación: Bearer token
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateMobileDevice } from "@/lib/mobile-api-auth";

export async function GET(request: NextRequest) {
  const device = await authenticateMobileDevice(request.headers.get("authorization"));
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
