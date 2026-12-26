/**
 * GET  /api/orders  → listar pedidos con paginación y filtros
 * POST /api/orders  → crear nuevo pedido
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { createNotification } from "@/lib/notifications";

const itemSchema = z.object({
  productId: z.string().optional(),
  title: z.string().min(1, "El título es obligatorio"),
  unitPrice: z.number().nonnegative("El precio debe ser >= 0"),
  quantity: z.number().int().min(1, "La cantidad mínima es 1"),
  variant: z.string().optional(),
});

const createOrderSchema = z.object({
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  customerPhone: z.string().optional(),
  items: z.array(itemSchema).min(1, "Se requiere al menos un artículo"),
  notes: z.string().optional(),
  shippingNotes: z.string().optional(),
  discount: z.number().nonnegative("El descuento debe ser >= 0").optional(),
  promotionId: z.string().optional(),
  amountPaid: z.number().nonnegative("El monto pagado debe ser >= 0").optional(),
});

function computePaymentStatus(amountPaid: number, total: number): string {
  if (amountPaid <= 0) return "unpaid";
  if (amountPaid >= total) return "paid";
  return "partial";
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10)));
    const search = searchParams.get("search") ?? "";
    const status = searchParams.get("status") ?? "";
    const paymentStatus = searchParams.get("paymentStatus") ?? "";

    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { orderNumber: { contains: search, mode: "insensitive" } },
        { customer: { name: { contains: search, mode: "insensitive" } } },
      ];
    }
    if (status) where.status = status;
    if (paymentStatus) where.paymentStatus = paymentStatus;

    const [orders, total] = await Promise.all([
      db.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true, phone: true } },
          _count: { select: { items: true } },
        },
      }),
      db.order.count({ where }),
    ]);

    const items = orders.map((o) => ({
      ...o,
      itemCount: o._count.items,
      _count: undefined,
    }));

    return NextResponse.json({
      orders: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Error al listar pedidos:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al listar pedidos" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createOrderSchema.parse(body);

    // Resolve customer
    let customerId = data.customerId ?? null;
    if (!customerId && data.customerName) {
      const customer = await db.customer.create({
        data: {
          name: data.customerName,
          phone: data.customerPhone ?? "",
        },
      });
      customerId = customer.id;
    }

    // Generate order number
    const orderCount = await db.order.count();
    const orderNumber = `ORD-${String(orderCount + 1).padStart(4, "0")}`;

    // Calculate totals
    const orderItems = data.items.map((item) => ({
      productId: item.productId ?? null,
      title: item.title,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      variant: item.variant ?? "",
      subtotal: item.unitPrice * item.quantity,
    }));

    const subtotal = orderItems.reduce((sum, i) => sum + i.subtotal, 0);
    const discount = data.discount ?? 0;
    const total = Math.max(0, subtotal - discount);
    const amountPaid = data.amountPaid ?? 0;
    const paymentStatus = computePaymentStatus(amountPaid, total);

    const userId = (s as { user: { id?: string } }).user.id ?? null;

    const order = await db.order.create({
      data: {
        orderNumber,
        customerId,
        status: "pending",
        subtotal,
        discount,
        total,
        paymentStatus,
        amountPaid,
        notes: data.notes ?? "",
        shippingNotes: data.shippingNotes ?? "",
        promotionId: data.promotionId ?? null,
        createdById: userId,
        items: {
          create: orderItems,
        },
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        items: true,
      },
    });

    // Fire-and-forget: notificación de nuevo pedido
    createNotification({
      type: "success",
      title: `Nuevo pedido ${order.orderNumber}`,
      message: `${order.items.length} producto${order.items.length !== 1 ? "s" : ""} · $${order.total.toFixed(2)}`,
      link: `/orders`,
    }).catch(() => {});

    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear pedido:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear pedido" }, { status: 500 });
  }
}
