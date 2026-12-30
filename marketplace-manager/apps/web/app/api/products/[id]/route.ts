import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";
import { normalizeSeason } from "@/lib/product-service";

const updateSchema = z.object({
  sku: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  price: z.number().positive().optional(),
  salePrice: z.number().positive().optional().nullable(),
  costPrice: z.number().min(0).optional().nullable(),
  category: z.string().min(1).optional(),
  status: z.enum(["ACTIVE", "PAUSED", "SOLD", "OUT_OF_STOCK"]).optional(),
  stock: z.number().int().min(0).optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
  season: z.string().optional(),
  condition: z.enum(["new", "used"]).optional(),
  /** Restaurar producto eliminado lógicamente (solo CATALOG_MANAGER y ADMIN). */
  restore: z.boolean().optional(),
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

    // Calcular stock reservado (pedidos pending/preparing)
    const reserved = await db.orderItem.aggregate({
      where: {
        productId: id,
        order: { status: { in: ["pending", "preparing"] } },
      },
      _sum: { quantity: true },
    });
    const reservedStock = reserved._sum.quantity ?? 0;

    return NextResponse.json({
      ...product,
      reservedStock,
      availableStock: product.stock - reservedStock,
    });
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

  const userRole = (s.user as { role?: string }).role;
  const userId   = (s.user as { id?: string }).id ?? null;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = updateSchema.parse(body);

    // CATALOG_MANAGER no puede cambiar el SKU (identificador de catálogo)
    if (userRole === "CATALOG_MANAGER" && data.sku !== undefined) {
      return NextResponse.json(
        { error: "CATALOG_MANAGER no puede modificar el SKU del producto." },
        { status: 403 }
      );
    }

    // Cargar estado actual para auditoría y lógica de restauración
    const current = await db.product.findUnique({ where: { id }, select: { price: true, salePrice: true, costPrice: true, stock: true, deletedAt: true, disfracesMaryCopyId: true, status: true } });
    if (!current) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    // Validar que salePrice sea menor al precio vigente
    if (data.salePrice !== undefined && data.salePrice !== null) {
      const effectivePrice = data.price ?? current.price;
      if (data.salePrice >= effectivePrice) {
        return NextResponse.json(
          { error: "El precio de oferta debe ser menor al precio regular." },
          { status: 400 }
        );
      }
    }

    // Construir los datos de actualización
    const { restore, ...updateFields } = data;
    const updateData: Record<string, unknown> = { ...updateFields };
    if (updateData.season !== undefined && typeof updateData.season === "string") {
      updateData.season = normalizeSeason(updateData.season);
    }

    if (restore === true) {
      updateData.deletedAt = null;
      if (!updateFields.status) updateData.status = "ACTIVE";
    }

    const product = await db.product.update({
      where: { id },
      data: updateData,
      include: { images: true, variants: true },
    });

    // ── Auditoría ──────────────────────────────────────────────────────────────
    const auditEntries: {
      productId: string;
      userId: string | null;
      action: string;
      oldValue: string | null;
      newValue: string | null;
    }[] = [];

    if (data.price !== undefined && data.price !== current.price) {
      auditEntries.push({
        productId: id,
        userId,
        action: "price_change",
        oldValue: JSON.stringify({ price: current.price }),
        newValue: JSON.stringify({ price: data.price }),
      });
    }
    if (data.stock !== undefined && data.stock !== current.stock) {
      auditEntries.push({
        productId: id,
        userId,
        action: "stock_change",
        oldValue: JSON.stringify({ stock: current.stock }),
        newValue: JSON.stringify({ stock: data.stock }),
      });
    }
    if (restore === true && current.deletedAt !== null) {
      auditEntries.push({
        productId: id,
        userId,
        action: "restore",
        oldValue: JSON.stringify({ deletedAt: current.deletedAt }),
        newValue: null,
      });
    }

    if (auditEntries.length > 0) {
      await db.$transaction(
        auditEntries.map((entry) =>
          db.productAuditLog.create({ data: entry })
        )
      );
    }

    // ── Movimiento de inventario ────────────────────────────────────────────
    if (data.stock !== undefined && data.stock !== current.stock) {
      const quantity = data.stock - current.stock;
      await db.inventoryMovement.create({
        data: {
          productId: id,
          type: quantity > 0 ? "in" : quantity < 0 ? "out" : "adjustment",
          quantity,
          previousStock: current.stock,
          newStock: data.stock,
          reason: "adjustment",
          notes: "Ajuste desde edición de producto",
          createdById: userId,
        },
      });
    }

    // ── Historial de precios ─────────────────────────────────────────────────
    const priceChanged = (data.price !== undefined && data.price !== current.price)
      || (data.salePrice !== undefined && data.salePrice !== current.salePrice)
      || (data.costPrice !== undefined && data.costPrice !== current.costPrice);

    if (priceChanged) {
      await db.priceHistory.create({
        data: {
          productId: id,
          price: product.price,
          salePrice: product.salePrice,
          costPrice: product.costPrice,
          source: "manual",
          changedById: userId,
        },
      });
    }

    // ── Sincronización con la tienda (best-effort) ─────────────────────────────
    // Sincroniza TODOS los cambios, no solo status/stock
    if (product.disfracesMaryCopyId) {
      import("@/lib/store-sync").then(({ pushToStore }) =>
        pushToStore(product.id).catch((err) =>
          console.error(`[products] Sync error ${product.id}:`, err instanceof Error ? err.message : err)
        )
      );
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

  const userRole = (s.user as { role?: string }).role;
  const userId   = (s.user as { id?: string }).id ?? null;

  try {
    const { id } = await params;
    const product = await db.product.findUnique({
      where: { id },
      select: { title: true, deletedAt: true, disfracesMaryCopyId: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    // CATALOG_MANAGER: borrado lógico reversible (soft delete)
    if (userRole === "CATALOG_MANAGER") {
      if (product.deletedAt !== null) {
        return NextResponse.json({ error: "El producto ya fue eliminado." }, { status: 409 });
      }
      const now = new Date();
      await db.$transaction([
        db.product.update({ where: { id }, data: { deletedAt: now } }),
        db.productAuditLog.create({
          data: {
            productId: id,
            userId,
            action: "soft_delete",
            oldValue: null,
            newValue: JSON.stringify({ deletedAt: now.toISOString(), title: product.title }),
          },
        }),
      ]);
      // Propagar desactivación a la tienda (best-effort)
      if (product.disfracesMaryCopyId) {
        import("@/lib/store-sync").then(({ pushToStore }) =>
          pushToStore(id).catch(() => {})
        );
      }
      return NextResponse.json({ success: true, softDeleted: true });
    }

    // ADMIN: borrado permanente
    // Desactivar en la tienda antes de eliminar (best-effort)
    if (product.disfracesMaryCopyId) {
      try {
        const { pushToStore } = await import("@/lib/store-sync");
        await pushToStore(id);
      } catch { /* best-effort */ }
    }
    await db.product.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting product:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar producto" }, { status: 500 });
  }
}
