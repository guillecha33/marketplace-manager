/**
 * GET /api/inventory/alerts — productos con stock bajo o agotado
 *
 * Retorna productos activos cuyo stock <= lowStockThreshold,
 * ordenados por urgencia (agotados primero, luego por stock ascendente).
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    // Productos activos con threshold configurado
    const candidates = await db.product.findMany({
      where: {
        deletedAt: null,
        status: { in: ["ACTIVE", "PAUSED"] },
        lowStockThreshold: { gt: 0 },
      },
      select: {
        id: true,
        sku: true,
        title: true,
        stock: true,
        lowStockThreshold: true,
        price: true,
        costPrice: true,
        images: { where: { isCover: true }, take: 1, select: { url: true } },
      },
      orderBy: [{ stock: "asc" }],
    });

    // Filtrar en JS: stock <= threshold (Prisma no soporta comparar columnas)
    const alerts = candidates.filter((p) => p.stock <= p.lowStockThreshold);

    // Separar agotados y bajo stock
    const outOfStock = alerts.filter((p) => p.stock === 0);
    const lowStockItems = alerts.filter((p) => p.stock > 0);

    // Productos sin movimiento en 30 días
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const noMovement = await db.product.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        stock: { gt: 0 },
        updatedAt: { lt: thirtyDaysAgo },
      },
      select: {
        id: true,
        sku: true,
        title: true,
        stock: true,
        price: true,
        costPrice: true,
        updatedAt: true,
        images: { where: { isCover: true }, take: 1, select: { url: true } },
      },
      orderBy: { updatedAt: "asc" },
      take: 20,
    });

    return NextResponse.json({
      outOfStock: outOfStock.length,
      lowStock: lowStockItems.length,
      noMovement: noMovement.length,
      alerts: [...outOfStock, ...lowStockItems],
      staleProducts: noMovement,
    });
  } catch (error) {
    console.error("Error fetching alerts:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener alertas" }, { status: 500 });
  }
}
