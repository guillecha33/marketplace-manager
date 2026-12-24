/**
 * GET    /api/promotions/[id]  → detalle de promoción con productos y estadísticas
 * PUT    /api/promotions/[id]  → actualizar promoción
 * DELETE /api/promotions/[id]  → eliminar promoción y sus asociaciones
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const CODE_REGEX = /^[A-Z0-9]+$/;

const updatePromotionSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(1000).optional(),
    type: z.enum(["percentage", "fixed"]).optional(),
    value: z.number().positive().optional(),
    code: z
      .string()
      .max(50)
      .regex(CODE_REGEX, "Solo letras mayúsculas y números")
      .optional()
      .nullable(),
    active: z.boolean().optional(),
    startsAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    maxUses: z.number().int().positive().nullable().optional(),
    scope: z.enum(["all", "category", "products"]).optional(),
    scopeCategory: z.string().max(200).optional(),
    productIds: z.array(z.string()).optional(),
  })
  .refine(
    (d) => !(d.type === "percentage" && d.value !== undefined && d.value > 100),
    { message: "El porcentaje no puede ser mayor a 100", path: ["value"] }
  );

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const promotion = await db.promotion.findUnique({
      where: { id },
      include: {
        products: {
          select: {
            id: true,
            productId: true,
            createdAt: true,
          },
        },
        createdBy: {
          select: { id: true, name: true },
        },
      },
    });

    if (!promotion) {
      return NextResponse.json({ error: "Promoción no encontrada" }, { status: 404 });
    }

    // Compute status
    const now = new Date();
    let status = "active";
    if (!promotion.active) status = "paused";
    else if (promotion.expiresAt && promotion.expiresAt < now) status = "expired";
    else if (promotion.maxUses !== null && promotion.uses >= promotion.maxUses) status = "expired";
    else if (promotion.startsAt > now) status = "scheduled";

    // Compute days remaining
    let daysRemaining: number | null = null;
    if (promotion.expiresAt && promotion.expiresAt > now) {
      daysRemaining = Math.ceil((promotion.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    }

    return NextResponse.json({
      ...promotion,
      status,
      daysRemaining,
      productCount: promotion.products.length,
    });
  } catch (error) {
    console.error("Error al obtener promoción:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener promoción" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const data = updatePromotionSchema.parse(body);

    const existing = await db.promotion.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Promoción no encontrada" }, { status: 404 });
    }

    // Validate percentage constraint with merged values
    const finalType = data.type ?? existing.type;
    const finalValue = data.value ?? existing.value;
    if (finalType === "percentage" && finalValue > 100) {
      return NextResponse.json(
        { error: "El porcentaje no puede ser mayor a 100" },
        { status: 400 }
      );
    }

    // Check code uniqueness if changed
    if (data.code !== undefined && data.code !== null && data.code !== existing.code) {
      const codeTaken = await db.promotion.findUnique({ where: { code: data.code } });
      if (codeTaken) {
        return NextResponse.json(
          { error: `El código "${data.code}" ya está en uso` },
          { status: 409 }
        );
      }
    }

    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.type !== undefined) updateData.type = data.type;
    if (data.value !== undefined) updateData.value = data.value;
    if (data.code !== undefined) updateData.code = data.code;
    if (data.active !== undefined) updateData.active = data.active;
    if (data.startsAt !== undefined) updateData.startsAt = new Date(data.startsAt);
    if (data.expiresAt !== undefined) {
      updateData.expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    }
    if (data.maxUses !== undefined) updateData.maxUses = data.maxUses;
    if (data.scope !== undefined) updateData.scope = data.scope;
    if (data.scopeCategory !== undefined) updateData.scopeCategory = data.scopeCategory;

    // Handle product associations if provided
    if (data.productIds !== undefined) {
      // Replace all product associations
      await db.promotionProduct.deleteMany({ where: { promotionId: id } });
      if (data.productIds.length > 0) {
        await db.promotionProduct.createMany({
          data: data.productIds.map((productId) => ({
            promotionId: id,
            productId,
          })),
        });
      }
    }

    const promotion = await db.promotion.update({
      where: { id },
      data: updateData,
      include: { _count: { select: { products: true } } },
    });

    return NextResponse.json({
      ...promotion,
      productCount: promotion._count.products,
      _count: undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar promoción:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar promoción" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const existing = await db.promotion.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Promoción no encontrada" }, { status: 404 });
    }

    // Cascade delete handles promotion_products
    await db.promotion.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error al eliminar promoción:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar promoción" }, { status: 500 });
  }
}
