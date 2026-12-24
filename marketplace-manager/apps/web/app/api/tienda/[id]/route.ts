/**
 * GET /api/tienda/[id] — Detalle de producto público.
 *
 * Retorna un solo producto con todas sus imágenes.
 * Solo si status="ACTIVE" y deletedAt IS NULL.
 *
 * Público — sin autenticación.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    const product = await db.product.findFirst({
      where: { id, status: "ACTIVE", deletedAt: null },
      select: {
        id: true,
        title: true,
        description: true,
        price: true,
        salePrice: true,
        category: true,
        season: true,
        condition: true,
        stock: true,
        images: {
          select: { url: true, isCover: true, order: true },
          orderBy: [{ isCover: "desc" }, { order: "asc" }],
        },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error("[GET /api/tienda/[id]]", error);
    return NextResponse.json({ error: "Error al cargar producto" }, { status: 500 });
  }
}
