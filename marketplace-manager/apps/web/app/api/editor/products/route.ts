/**
 * API del editor móvil — solo para CATALOG_MANAGER y ADMIN.
 *
 * GET  /api/editor/products — listar borradores
 *   CATALOG_MANAGER y ADMIN: todos los borradores del catálogo
 *
 * POST /api/editor/products — crear borrador nuevo
 *
 * El middleware garantiza que solo CATALOG_MANAGER y ADMIN llegan aquí.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const createSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional().default(""),
  condition: z.enum(["new", "used"]).optional().default("new"),
});

// GET /api/editor/products — listar borradores
export async function GET(_request: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const userId = (session.user as { id?: string }).id;
  if (!userId) {
    return NextResponse.json({ error: "Sin ID de usuario" }, { status: 400 });
  }

  // CATALOG_MANAGER y ADMIN ven todos los borradores del catálogo (no solo los propios).
  const userRole = (session.user as { role?: string }).role;
  const isFullAccess = userRole === "CATALOG_MANAGER" || userRole === "ADMIN";

  const products = await db.product.findMany({
    where: {
      ...(!isFullAccess && { createdById: userId }),
      status: "DRAFT",
      deletedAt: null,
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      createdAt: true,
      createdBy: { select: { name: true } },
      images: {
        select: { id: true, url: true, order: true },
        orderBy: { order: "asc" },
        take: 1, // solo portada
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ products });
}

// POST /api/editor/products — crear borrador nuevo
export async function POST(request: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const userId = (session.user as { id?: string }).id;
  if (!userId) {
    return NextResponse.json({ error: "Sin ID de usuario" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const { title, description, condition } = createSchema.parse(body);

    // Generar SKU único (timestamp + aleatorio)
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const sku = `DRAFT-${Date.now()}-${suffix}`;

    const product = await db.product.create({
      data: {
        sku,
        title,
        description,
        price: 0,     // Sin precio hasta que admin revise
        category: "", // Sin categoría hasta revisión
        condition,
        status: "DRAFT",
        stock: 0,
        createdById: userId,
      },
      select: {
        id: true,
        title: true,
        sku: true,
        status: true,
        createdAt: true,
      },
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear producto:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear producto" }, { status: 500 });
  }
}
