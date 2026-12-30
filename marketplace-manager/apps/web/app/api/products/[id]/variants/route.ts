import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const variantSchema = z.object({
  size: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
  stock: z.number().int().min(0).optional().default(0),
  sku: z.string().optional().nullable(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const body = await request.json();
    const data = variantSchema.parse(body);

    const variant = await db.productVariant.create({
      data: { ...data, productId: id },
    });

    // Encolar sync de variantes
    const product = await db.product.findUnique({ where: { id }, select: { disfracesMaryCopyId: true } });
    if (product?.disfracesMaryCopyId) {
      const { enqueueSync } = await import("@/lib/sync-events");
      await enqueueSync(id, "push", "manager");
    }

    return NextResponse.json(variant, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating variant:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear variante" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const variantId = searchParams.get("variantId");

    if (!variantId) {
      return NextResponse.json({ error: "variantId requerido" }, { status: 400 });
    }

    const result = await db.productVariant.deleteMany({ where: { id: variantId, productId: id } });
    if (result.count === 0) {
      return NextResponse.json({ error: "Variante no encontrada" }, { status: 404 });
    }

    // Encolar sync tras eliminar variante
    const prod = await db.product.findUnique({ where: { id }, select: { disfracesMaryCopyId: true } });
    if (prod?.disfracesMaryCopyId) {
      const { enqueueSync } = await import("@/lib/sync-events");
      await enqueueSync(id, "push", "manager");
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting variant:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar variante" }, { status: 500 });
  }
}
