/**
 * PATCH /api/products/[id]/quick-edit — edición rápida de stock/precio desde móvil
 *
 * Solo acepta campos de edición rápida (stock, price, salePrice, status).
 * Registra InventoryMovement y PriceHistory automáticamente.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";
import { notifyLowStock } from "@/lib/notifications";

const quickEditSchema = z.object({
  stock: z.number().int().min(0).optional(),
  price: z.number().positive().optional(),
  salePrice: z.number().positive().optional().nullable(),
  status: z.enum(["ACTIVE", "PAUSED", "SOLD", "OUT_OF_STOCK"]).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = quickEditSchema.parse(body);

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Sin campos para actualizar" }, { status: 400 });
    }

    const result = await db.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id },
        select: { stock: true, price: true, salePrice: true, costPrice: true },
      });
      if (!current) throw new Error("NOT_FOUND");

      // Actualizar producto
      const updated = await tx.product.update({
        where: { id },
        data: {
          ...(data.stock !== undefined && { stock: data.stock }),
          ...(data.price !== undefined && { price: data.price }),
          ...(data.salePrice !== undefined && { salePrice: data.salePrice }),
          ...(data.status !== undefined && { status: data.status }),
        },
        select: { id: true, stock: true, price: true, salePrice: true, status: true, title: true },
      });

      // InventoryMovement si cambió stock
      if (data.stock !== undefined && data.stock !== current.stock) {
        const quantity = data.stock - current.stock;
        await tx.inventoryMovement.create({
          data: {
            productId: id,
            type: quantity > 0 ? "in" : quantity < 0 ? "out" : "adjustment",
            quantity,
            previousStock: current.stock,
            newStock: data.stock,
            reason: "adjustment",
            notes: "Edición rápida móvil",
            createdById: userId,
          },
        });
      }

      // PriceHistory si cambió precio
      const priceChanged = (data.price !== undefined && data.price !== current.price)
        || (data.salePrice !== undefined && data.salePrice !== current.salePrice);
      if (priceChanged) {
        await tx.priceHistory.create({
          data: {
            productId: id,
            price: updated.price,
            salePrice: updated.salePrice,
            costPrice: current.costPrice,
            source: "manual",
            changedById: userId,
          },
        });
      }

      return updated;
    });

    // Fire-and-forget: notificación de stock bajo
    if (data.stock !== undefined) {
      const threshold = await db.product.findUnique({ where: { id }, select: { lowStockThreshold: true } });
      if (threshold && threshold.lowStockThreshold > 0 && data.stock <= threshold.lowStockThreshold) {
        notifyLowStock(id, result.title, data.stock).catch(() => {});
      }
    }

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    console.error("Quick-edit error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
