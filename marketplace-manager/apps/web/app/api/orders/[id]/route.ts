/**
 * GET    /api/orders/[id]  → detalle completo del pedido
 * PUT    /api/orders/[id]  → actualizar pedido (estado, pago, notas, descuento)
 * DELETE /api/orders/[id]  → eliminar pedido (solo pending o cancelled)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const updateOrderSchema = z.object({
  status: z.enum(["pending", "preparing", "shipped", "delivered", "cancelled"]).optional(),
  paymentStatus: z.enum(["unpaid", "partial", "paid"]).optional(),
  amountPaid: z.number().nonnegative().optional(),
  notes: z.string().optional(),
  shippingNotes: z.string().optional(),
  discount: z.number().nonnegative().optional(),
});

function computePaymentStatus(amountPaid: number, total: number): string {
  if (amountPaid <= 0) return "unpaid";
  if (amountPaid >= total) return "paid";
  return "partial";
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const order = await db.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: true,
        createdBy: { select: { id: true, name: true } },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    }

    return NextResponse.json(order);
  } catch (error) {
    console.error("Error al obtener pedido:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener pedido" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const body = await request.json();
    const data = updateOrderSchema.parse(body);

    const existing = await db.order.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    }

    // Build update data
    const updateData: Record<string, unknown> = {};
    if (data.status !== undefined) updateData.status = data.status;
    if (data.notes !== undefined) updateData.notes = data.notes;
    if (data.shippingNotes !== undefined) updateData.shippingNotes = data.shippingNotes;

    // Recalculate total if discount changes
    let currentTotal = existing.total;
    if (data.discount !== undefined) {
      updateData.discount = data.discount;
      currentTotal = Math.max(0, existing.subtotal - data.discount);
      updateData.total = currentTotal;
    }

    // Recalculate payment status if amountPaid changes
    if (data.amountPaid !== undefined) {
      updateData.amountPaid = data.amountPaid;
      updateData.paymentStatus = computePaymentStatus(data.amountPaid, currentTotal);
    } else if (data.paymentStatus !== undefined) {
      updateData.paymentStatus = data.paymentStatus;
    }

    const order = await db.order.update({
      where: { id },
      data: updateData,
      include: {
        customer: true,
        items: true,
        createdBy: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json(order);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar pedido:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar pedido" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const existing = await db.order.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
    }

    if (existing.status !== "pending" && existing.status !== "cancelled") {
      return NextResponse.json(
        { error: "Solo se pueden eliminar pedidos pendientes o cancelados" },
        { status: 400 }
      );
    }

    await db.order.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error al eliminar pedido:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar pedido" }, { status: 500 });
  }
}
