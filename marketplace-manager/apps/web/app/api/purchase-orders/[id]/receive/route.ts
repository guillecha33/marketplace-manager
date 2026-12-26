/**
 * POST /api/purchase-orders/[id]/receive — recibir mercancía
 * Actualiza receivedQty de cada item y ajusta el stock del producto vinculado.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const receiveSchema = z.object({
  items: z.array(z.object({
    itemId: z.string(),
    receivedQty: z.number().int().min(0),
  })),
});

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
    const data = receiveSchema.parse(body);

    const result = await db.$transaction(async (tx) => {
      const order = await tx.purchaseOrder.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!order) throw new Error("NOT_FOUND");

      const stockUpdates: { productId: string; delta: number }[] = [];

      for (const received of data.items) {
        const item = order.items.find((i) => i.id === received.itemId);
        if (!item) continue;

        const delta = received.receivedQty - item.receivedQty;
        await tx.purchaseOrderItem.update({
          where: { id: item.id },
          data: { receivedQty: received.receivedQty },
        });

        if (item.productId && delta !== 0) {
          stockUpdates.push({ productId: item.productId, delta });
        }
      }

      // Actualizar stock de productos
      for (const { productId, delta } of stockUpdates) {
        const product = await tx.product.findUnique({
          where: { id: productId },
          select: { stock: true },
        });
        if (!product) continue;

        const newStock = Math.max(0, product.stock + delta);
        await tx.product.update({
          where: { id: productId },
          data: { stock: newStock },
        });

        await tx.inventoryMovement.create({
          data: {
            productId,
            type: delta > 0 ? "in" : "out",
            quantity: delta,
            previousStock: product.stock,
            newStock,
            reason: "purchase",
            reference: order.orderNumber,
            createdById: userId,
          },
        });
      }

      // Verificar si todos los items están completos
      const updatedItems = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId: id },
      });
      const allReceived = updatedItems.every((i) => i.receivedQty >= i.quantity);
      const someReceived = updatedItems.some((i) => i.receivedQty > 0);

      const newStatus = allReceived ? "received" : someReceived ? "partial" : order.status;
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: newStatus,
          ...(allReceived ? { receivedAt: new Date() } : {}),
        },
      });

      return { stockUpdates: stockUpdates.length, status: newStatus };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Orden no encontrada" }, { status: 404 });
    }
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al recibir" }, { status: 500 });
  }
}
