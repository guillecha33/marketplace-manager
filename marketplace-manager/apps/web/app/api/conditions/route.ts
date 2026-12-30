/**
 * GET /api/conditions
 * Condiciones distintas usadas en productos no eliminados.
 * Autenticación: sesión web (NextAuth).
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

const DEFAULT_CONDITIONS = ["new", "used"];

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const rows = await db.product.findMany({
    where: { deletedAt: null, condition: { not: "" } },
    select: { condition: true },
    distinct: ["condition"],
    orderBy: { condition: "asc" },
  });

  const fromDb = rows.map((r) => r.condition.trim()).filter(Boolean);
  // Merge defaults + DB values, deduplicate
  const all = [...new Set([...DEFAULT_CONDITIONS, ...fromDb])].sort((a, b) => a.localeCompare(b));

  return NextResponse.json({ conditions: all });
}
