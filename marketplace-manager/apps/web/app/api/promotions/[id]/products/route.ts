/**
 * POST   /api/promotions/[id]/products  → agregar productos a una promoción
 * DELETE /api/promotions/[id]/products  → quitar un producto de una promoción (?productId=xxx)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const addProductsSchema = z.object({
  productIds: z.array(z.string()).min(1, "Se requiere al menos un producto"),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const promotion = await db.promotion.findUnique({ where: { id } });
    if (!promotion) {
      return NextResponse.json({ error: "Promoción no encontrada" }, { status: 404 });
    }

    const body = await request.json();
    const { productIds } = addProductsSchema.parse(body);

    // Filter out already-associated products
    const existing = await db.promotionProduct.findMany({
      where: { promotionId: id, productId: { in: productIds } },
      select: { productId: true },
    });
    const existingIds = new Set(existing.map((e) => e.productId));
    const newIds = productIds.filter((pid) => !existingIds.has(pid));

    if (newIds.length > 0) {
      await db.promotionProduct.createMany({
        data: newIds.map((productId) => ({
          promotionId: id,
          productId,
        })),
      });
    }

    const count = await db.promotionProduct.count({ where: { promotionId: id } });

    return NextResponse.json({ ok: true, added: newIds.length, totalProducts: count }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al agregar productos:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al agregar productos" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const productId = request.nextUrl.searchParams.get("productId");
    if (!productId) {
      return NextResponse.json({ error: "Se requiere productId" }, { status: 400 });
    }

    const promotion = await db.promotion.findUnique({ where: { id } });
    if (!promotion) {
      return NextResponse.json({ error: "Promoción no encontrada" }, { status: 404 });
    }

    const deleted = await db.promotionProduct.deleteMany({
      where: { promotionId: id, productId },
    });

    if (deleted.count === 0) {
      return NextResponse.json({ error: "El producto no está asociado a esta promoción" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error al quitar producto:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al quitar producto" }, { status: 500 });
  }
}
