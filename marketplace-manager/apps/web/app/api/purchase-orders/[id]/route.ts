import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const updateSchema = z.object({
  status: z.enum(["draft", "ordered", "partial", "received", "cancelled"]).optional(),
  notes: z.string().optional(),
  shipping: z.number().min(0).optional(),
  orderedAt: z.string().datetime().optional().nullable(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const order = await db.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        items: true,
        createdBy: { select: { name: true } },
      },
    });
    if (!order) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    return NextResponse.json(order);
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const body = await request.json();
    const data = updateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.status) updateData.status = data.status;
    if (data.notes !== undefined) updateData.notes = data.notes;
    if (data.shipping !== undefined) updateData.shipping = data.shipping;
    if (data.orderedAt !== undefined) {
      updateData.orderedAt = data.orderedAt ? new Date(data.orderedAt) : null;
    }
    if (data.status === "received") updateData.receivedAt = new Date();

    const order = await db.purchaseOrder.update({
      where: { id },
      data: updateData,
      include: { supplier: true, items: true },
    });

    return NextResponse.json(order);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    await db.purchaseOrder.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
