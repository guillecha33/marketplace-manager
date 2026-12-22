/**
 * GET /api/categories
 * Categorías distintas usadas en productos no eliminados.
 * Autenticación: sesión web (NextAuth).
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const rows = await db.product.findMany({
    where: { deletedAt: null, category: { not: "" } },
    select: { category: true },
    distinct: ["category"],
    orderBy: { category: "asc" },
  });

  const categories = rows
    .map((r) => r.category.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  return NextResponse.json({ categories });
}
