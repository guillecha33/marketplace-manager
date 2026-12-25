/**
 * GET    /api/expenses/[id]  → detalle del gasto
 * PUT    /api/expenses/[id]  → actualizar gasto
 * DELETE /api/expenses/[id]  → eliminar gasto
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const CATEGORIES = ["inventario", "envio", "publicidad", "renta", "servicios", "materiales", "otro"] as const;
const PAYMENT_METHODS = ["efectivo", "transferencia", "tarjeta", "otro"] as const;

const updateExpenseSchema = z.object({
  description: z.string().min(1).optional(),
  amount: z.number().positive().optional(),
  category: z.enum(CATEGORIES).optional(),
  productId: z.string().nullable().optional(),
  campaignId: z.string().nullable().optional(),
  reference: z.string().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  date: z.string().datetime().optional(),
  notes: z.string().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const expense = await db.expense.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true } },
      },
    });

    if (!expense) {
      return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
    }

    return NextResponse.json(expense);
  } catch (error) {
    console.error("Error al obtener gasto:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener gasto" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const body = await request.json();
    const data = updateExpenseSchema.parse(body);

    const existing = await db.expense.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    if (data.description !== undefined) updateData.description = data.description;
    if (data.amount !== undefined) updateData.amount = data.amount;
    if (data.category !== undefined) updateData.category = data.category;
    if (data.productId !== undefined) updateData.productId = data.productId;
    if (data.campaignId !== undefined) updateData.campaignId = data.campaignId;
    if (data.reference !== undefined) updateData.reference = data.reference;
    if (data.paymentMethod !== undefined) updateData.paymentMethod = data.paymentMethod;
    if (data.date !== undefined) updateData.date = new Date(data.date);
    if (data.notes !== undefined) updateData.notes = data.notes;

    const expense = await db.expense.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json(expense);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar gasto:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar gasto" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const existing = await db.expense.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
    }

    await db.expense.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error al eliminar gasto:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar gasto" }, { status: 500 });
  }
}
