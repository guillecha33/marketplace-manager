/**
 * GET  /api/promotions  → listar promociones con paginación y filtros
 * POST /api/promotions  → crear nueva promoción
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const CODE_REGEX = /^[A-Z0-9]+$/;

const createPromotionSchema = z
  .object({
    name: z.string().min(1, "El nombre es obligatorio").max(200),
    description: z.string().max(1000).optional(),
    type: z.enum(["percentage", "fixed"]),
    value: z.number().positive("El valor debe ser positivo"),
    code: z
      .string()
      .max(50)
      .regex(CODE_REGEX, "Solo letras mayúsculas y números")
      .optional()
      .nullable(),
    generateCode: z.boolean().optional(),
    startsAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime().optional().nullable(),
    maxUses: z.number().int().positive().optional().nullable(),
    scope: z.enum(["all", "category", "products"]).default("all"),
    scopeCategory: z.string().max(200).optional(),
    productIds: z.array(z.string()).optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (d) => !(d.type === "percentage" && d.value > 100),
    { message: "El porcentaje no puede ser mayor a 100", path: ["value"] }
  )
  .refine(
    (d) => !(d.scope === "category" && !d.scopeCategory),
    { message: "Categoría requerida cuando el alcance es por categoría", path: ["scopeCategory"] }
  );

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/** Calcula el estado visual de una promoción */
function computeStatus(promo: { active: boolean; startsAt: Date; expiresAt: Date | null; maxUses: number | null; uses: number }) {
  if (!promo.active) return "paused";
  const now = new Date();
  if (promo.expiresAt && promo.expiresAt < now) return "expired";
  if (promo.maxUses !== null && promo.uses >= promo.maxUses) return "expired";
  if (promo.startsAt > now) return "scheduled";
  return "active";
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10)));
    const search = searchParams.get("search") ?? "";
    const activeFilter = searchParams.get("active");

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }
    if (activeFilter === "true") where.active = true;
    if (activeFilter === "false") where.active = false;

    const [promotions, total] = await Promise.all([
      db.promotion.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { products: true } },
        },
      }),
      db.promotion.count({ where }),
    ]);

    const items = promotions.map((p) => ({
      ...p,
      productCount: p._count.products,
      status: computeStatus(p),
      _count: undefined,
    }));

    return NextResponse.json({
      promotions: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Error al listar promociones:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al listar promociones" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createPromotionSchema.parse(body);

    // Resolve code
    let code: string | null = data.code ?? null;
    if (!code && data.generateCode) {
      // Generate unique code with retry
      for (let i = 0; i < 5; i++) {
        const candidate = generateCode();
        const existing = await db.promotion.findUnique({ where: { code: candidate } });
        if (!existing) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        return NextResponse.json({ error: "No se pudo generar un código único" }, { status: 500 });
      }
    }

    // Check code uniqueness if provided
    if (code) {
      const existing = await db.promotion.findUnique({ where: { code } });
      if (existing) {
        return NextResponse.json(
          { error: `El código "${code}" ya está en uso` },
          { status: 409 }
        );
      }
    }

    const userId = (s as { user: { id?: string } }).user.id ?? null;

    const promotion = await db.promotion.create({
      data: {
        name: data.name,
        description: data.description ?? "",
        type: data.type,
        value: data.value,
        code,
        active: data.active ?? true,
        startsAt: data.startsAt ? new Date(data.startsAt) : new Date(),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        maxUses: data.maxUses ?? null,
        scope: data.scope,
        scopeCategory: data.scopeCategory ?? "",
        createdById: userId,
        ...(data.productIds?.length
          ? {
              products: {
                create: data.productIds.map((productId) => ({ productId })),
              },
            }
          : {}),
      },
      include: { _count: { select: { products: true } } },
    });

    return NextResponse.json(
      { ...promotion, productCount: promotion._count.products, _count: undefined },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear promoción:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear promoción" }, { status: 500 });
  }
}
