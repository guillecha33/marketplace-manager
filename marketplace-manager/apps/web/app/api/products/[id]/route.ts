import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const updateSchema = z.object({
  sku: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  price: z.number().positive().optional(),
  salePrice: z.number().positive().optional().nullable(),
  category: z.string().min(1).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "SOLD", "OUT_OF_STOCK"]).optional(),
  stock: z.number().int().min(0).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const product = await db.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: { order: "asc" } },
        variants: true,
        listings: {
          include: { draft: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error("Error fetching product:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener producto" }, { status: 500 });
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

    const product = await db.product.update({
      where: { id },
      data,
      include: { images: true, variants: true },
    });

    // Sincronizar con Disfraces Mary solo si hay campo relevante
    if (product.disfracesMaryCopyId) {
      const needsSync = data.status !== undefined || data.stock !== undefined;
      if (needsSync) {
        const { syncUpdateProduct } = await import("@/lib/disfraces-mary-sync");

        // Reglas de visibilidad:
        // - stock 0 → desactivar (agotado)
        // - stock > 0 y status ACTIVE → activar
        // - status PAUSED o SOLD → desactivar (intención admin, no reponer automáticamente)
        // - status OUT_OF_STOCK → desactivar (igual que stock 0)
        const stockIsZero = data.stock !== undefined ? data.stock === 0 : product.stock === 0;
        const intentionallyPaused = product.status === "PAUSED" || product.status === "SOLD";
        const isActive = !stockIsZero && !intentionallyPaused && product.status === "ACTIVE";

        await syncUpdateProduct(product.id, product.disfracesMaryCopyId, {
          active: isActive,
          ...(data.stock !== undefined && { stock: data.stock }),
        });
      }
    }

    return NextResponse.json(product);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error updating product:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar producto" }, { status: 500 });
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
    await db.product.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting product:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar producto" }, { status: 500 });
  }
}
