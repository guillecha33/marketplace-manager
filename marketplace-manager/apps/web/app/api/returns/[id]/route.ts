import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const updateSchema = z.object({
  status: z.enum(["pending", "approved", "completed", "rejected"]).optional(),
  type: z.enum(["refund", "exchange", "credit", "rejected"]).optional(),
  notes: z.string().optional(),
  evidence: z.string().optional(),
  stockReturned: z.boolean().optional(),
  amount: z.number().min(0).optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const item = await db.return.findUnique({
      where: { id },
      include: {
        order: { select: { orderNumber: true, total: true } },
        createdBy: { select: { name: true } },
      },
    });
    if (!item) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    return NextResponse.json(item);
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
  const userId = (s.user as { id?: string }).id ?? null;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = updateSchema.parse(body);

    const current = await db.return.findUnique({ where: { id } });
    if (!current) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

    // Si se aprueba y se marca stockReturned, devolver stock al producto
    if (data.stockReturned && !current.stockReturned && current.productId) {
      await db.$transaction(async (tx) => {
        const product = await tx.product.findUnique({
          where: { id: current.productId! },
          select: { stock: true },
        });
        if (product) {
          const newStock = product.stock + 1;
          await tx.product.update({
            where: { id: current.productId! },
            data: { stock: newStock },
          });
          await tx.inventoryMovement.create({
            data: {
              productId: current.productId!,
              type: "in",
              quantity: 1,
              previousStock: product.stock,
              newStock,
              reason: "return",
              reference: `Devolución ${id}`,
              createdById: userId,
            },
          });
        }
      });
    }

    const updated = await db.return.update({
      where: { id },
      data,
      include: { order: { select: { orderNumber: true } } },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
