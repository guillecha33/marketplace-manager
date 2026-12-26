import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const itemSchema = z.object({
  productId: z.string().optional().nullable(),
  description: z.string().optional().default(""),
  quantity: z.number().int().min(1).default(1),
  unitCost: z.number().min(0).default(0),
});

const createSchema = z.object({
  supplierId: z.string().min(1),
  notes: z.string().optional().default(""),
  shipping: z.number().min(0).optional().default(0),
  items: z.array(itemSchema).min(1),
});

async function nextOrderNumber(): Promise<string> {
  const last = await db.purchaseOrder.findFirst({
    orderBy: { createdAt: "desc" },
    select: { orderNumber: true },
  });
  if (!last) return "PO-0001";
  const num = parseInt(last.orderNumber.replace("PO-", "")) || 0;
  return `PO-${String(num + 1).padStart(4, "0")}`;
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const status = new URL(request.url).searchParams.get("status") || "";
    const where = status ? { status } : {};
    const orders = await db.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { name: true } },
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(orders);
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;
  try {
    const body = await request.json();
    const data = createSchema.parse(body);

    const orderNumber = await nextOrderNumber();
    const subtotal = data.items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0);
    const total = subtotal + (data.shipping ?? 0);

    const order = await db.purchaseOrder.create({
      data: {
        orderNumber,
        supplierId: data.supplierId,
        notes: data.notes,
        shipping: data.shipping ?? 0,
        subtotal,
        total,
        createdById: userId,
        items: {
          create: data.items.map((item) => ({
            productId: item.productId || null,
            description: item.description,
            quantity: item.quantity,
            unitCost: item.unitCost,
            subtotal: item.quantity * item.unitCost,
          })),
        },
      },
      include: {
        supplier: { select: { name: true } },
        items: true,
      },
    });

    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear orden" }, { status: 500 });
  }
}
