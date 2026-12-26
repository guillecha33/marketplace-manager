/**
 * GET /api/customers/[id]  → detalle del cliente con historial de pedidos
 * PUT /api/customers/[id]  → actualizar datos del cliente
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const updateCustomerSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  phone: z.string().max(50).optional(),
  email: z.string().max(200).optional(),
  notes: z.string().max(1000).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const customer = await db.customer.findUnique({
      where: { id },
      include: {
        orders: {
          orderBy: { createdAt: "desc" },
          include: {
            _count: { select: { items: true } },
          },
        },
      },
    });

    if (!customer) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }

    // CRM metrics
    const orders = customer.orders;
    const deliveredOrders = orders.filter((o) => o.status === "delivered");
    const totalSpent = deliveredOrders.reduce((s, o) => s + o.amountPaid, 0);
    const totalOrders = orders.length;
    const avgOrderValue = deliveredOrders.length > 0 ? totalSpent / deliveredOrders.length : 0;
    const firstOrder = orders.length > 0 ? orders[orders.length - 1].createdAt : null;
    const lastOrder = orders.length > 0 ? orders[0].createdAt : null;

    // Returns count
    const returnsCount = await db.return.count({ where: { customerId: id } });

    return NextResponse.json({
      ...customer,
      crm: {
        totalOrders,
        deliveredOrders: deliveredOrders.length,
        totalSpent,
        avgOrderValue: Math.round(avgOrderValue * 100) / 100,
        firstOrder,
        lastOrder,
        returnsCount,
        daysSinceLastOrder: lastOrder ? Math.floor((Date.now() - new Date(lastOrder).getTime()) / 86400000) : null,
      },
    });
  } catch (error) {
    console.error("Error al obtener cliente:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener cliente" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await context.params;

  try {
    const body = await request.json();
    const data = updateCustomerSchema.parse(body);

    const existing = await db.customer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
    }

    const customer = await db.customer.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.email !== undefined && { email: data.email }),
        ...(data.notes !== undefined && { notes: data.notes }),
      },
    });

    return NextResponse.json(customer);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar cliente:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar cliente" }, { status: 500 });
  }
}
