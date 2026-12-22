import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const [counts, stockAgg] = await Promise.all([
      db.product.groupBy({
        by: ["status"],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      db.product.aggregate({
        where: { deletedAt: null },
        _sum: { stock: true },
      }),
    ]);

    const byStatus = Object.fromEntries(
      counts.map((r) => [r.status, r._count._all])
    );

    const total = counts.reduce((acc, r) => acc + r._count._all, 0);

    return NextResponse.json({
      total,
      active: byStatus["ACTIVE"] ?? 0,
      paused: byStatus["PAUSED"] ?? 0,
      sold: byStatus["SOLD"] ?? 0,
      outOfStock: byStatus["OUT_OF_STOCK"] ?? 0,
      totalStock: stockAgg._sum.stock ?? 0,
    });
  } catch (error) {
    console.error("Error fetching stats:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener estadísticas" }, { status: 500 });
  }
}
