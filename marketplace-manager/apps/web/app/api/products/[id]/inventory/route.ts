/**
 * GET  /api/products/[id]/inventory — historial de movimientos de inventario
 * POST /api/products/[id]/inventory — registrar ajuste manual de stock
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";
import { notifyLowStock } from "@/lib/notifications";

const adjustmentSchema = z.object({
  /** Nuevo stock absoluto (si se proporciona, calcula delta automáticamente) */
  newStock: z.number().int().min(0).optional(),
  /** Delta de stock (positivo = entrada, negativo = salida) */
  quantity: z.number().int().optional(),
  reason: z.enum(["purchase", "sale", "return", "adjustment", "damage", "initial", "transfer"]).optional().default("adjustment"),
  notes: z.string().optional().default(""),
  reference: z.string().optional().default(""),
}).refine(
  (data) => data.newStock !== undefined || data.quantity !== undefined,
  { message: "Se requiere newStock o quantity" }
);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 50));
    const type = searchParams.get("type") || "";
    const reason = searchParams.get("reason") || "";

    const product = await db.product.findUnique({
      where: { id },
      select: { id: true, stock: true, title: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const where: Record<string, unknown> = { productId: id };
    if (type && ["in", "out", "adjustment"].includes(type)) where.type = type;
    if (reason) where.reason = reason;

    const [movements, total] = await db.$transaction([
      db.inventoryMovement.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        include: {
          createdBy: { select: { name: true } },
        },
      }),
      db.inventoryMovement.count({ where }),
    ]);

    return NextResponse.json({
      movements,
      total,
      currentStock: product.stock,
    });
  } catch (error) {
    console.error("Error fetching inventory:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener historial" }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = adjustmentSchema.parse(body);

    // Obtener stock actual dentro de transacción para evitar race conditions
    const result = await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id },
        select: { stock: true },
      });
      if (!product) {
        throw new Error("NOT_FOUND");
      }

      const previousStock = product.stock;
      let quantity: number;
      let newStock: number;

      if (data.newStock !== undefined) {
        // Ajuste absoluto: el usuario indicó el stock final
        newStock = data.newStock;
        quantity = newStock - previousStock;
      } else {
        // Delta: el usuario indicó cuánto cambió
        quantity = data.quantity!;
        newStock = previousStock + quantity;
        if (newStock < 0) newStock = 0;
      }

      const type = quantity > 0 ? "in" : quantity < 0 ? "out" : "adjustment";

      // Actualizar stock del producto
      await tx.product.update({
        where: { id },
        data: { stock: newStock },
      });

      // Registrar movimiento
      const movement = await tx.inventoryMovement.create({
        data: {
          productId: id,
          type,
          quantity,
          previousStock,
          newStock,
          reason: data.reason,
          notes: data.notes,
          reference: data.reference,
          createdById: userId,
        },
      });

      // Registrar en audit log también
      await tx.productAuditLog.create({
        data: {
          productId: id,
          userId,
          action: "stock_change",
          oldValue: JSON.stringify({ stock: previousStock }),
          newValue: JSON.stringify({ stock: newStock, reason: data.reason, notes: data.notes }),
        },
      });

      return { movement, previousStock, newStock };
    });

    // Fire-and-forget: notificación de stock bajo
    const product = await db.product.findUnique({ where: { id }, select: { title: true, lowStockThreshold: true } });
    if (product && product.lowStockThreshold > 0 && result.newStock <= product.lowStockThreshold) {
      notifyLowStock(id, product.title, result.newStock).catch(() => {});
    }

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }
    console.error("Error adjusting inventory:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al ajustar inventario" }, { status: 500 });
  }
}
