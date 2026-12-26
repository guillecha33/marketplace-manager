import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";
import { normalizeSeason } from "@/lib/product-service";

const productSchema = z.object({
  sku: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional().default(""),
  price: z.number().positive(),
  salePrice: z.number().positive().optional().nullable(),
  costPrice: z.number().min(0).optional().nullable(),
  category: z.string().min(1),
  status: z.enum(["ACTIVE", "PAUSED", "SOLD", "OUT_OF_STOCK"]).optional().default("ACTIVE"),
  stock: z.number().int().min(0).optional().default(0),
  lowStockThreshold: z.number().int().min(0).optional().default(3),
  condition: z.enum(["new", "used"]).optional().default("new"),
  season: z.string().optional().default(""),
}).superRefine((data, ctx) => {
  if (data.salePrice != null && data.salePrice >= data.price) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["salePrice"],
      message: "El precio de oferta debe ser menor al precio regular.",
    });
  }
});

function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, (c) => `\\${c}`);
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "";
    const status = searchParams.get("status") || "";
    const season = searchParams.get("season") || "";
    const rawCondition = searchParams.get("condition")?.trim().toLowerCase() ?? "";
    const condition = rawCondition === "new" || rawCondition === "used" ? rawCondition : "";
    // Solo ADMIN puede ver productos con borrado lógico aplicado
    const userRole = (s.user as { role?: string }).role;
    const includeDeleted = userRole === "ADMIN" && searchParams.get("includeDeleted") === "true";

    const rawLimit  = searchParams.get("limit");
    const rawOffset = searchParams.get("offset");
    const rawPage   = searchParams.get("page");

    const limitNum  = rawLimit  && !isNaN(Number(rawLimit))  ? Math.max(1, Math.min(200, Number(rawLimit)))  : undefined;
    const offsetNum = rawOffset && !isNaN(Number(rawOffset)) ? Math.max(0, Number(rawOffset)) : undefined;
    // Soporte alternativo: ?page=N (base-1) con ?limit
    const pageNum   = rawPage   && !isNaN(Number(rawPage))   ? Math.max(1, Number(rawPage))   : undefined;
    const computedSkip = offsetNum ?? (pageNum && limitNum ? (pageNum - 1) * limitNum : undefined);

    const safeSearch = escapeLike(search);

    const where = {
      AND: [
        // Por defecto excluir productos eliminados lógicamente
        includeDeleted ? {} : { deletedAt: null },
        safeSearch
          ? {
              OR: [
                { title: { contains: safeSearch, mode: "insensitive" as const } },
                { sku: { contains: safeSearch, mode: "insensitive" as const } },
              ],
            }
          : {},
        category ? { category: { equals: category, mode: "insensitive" as const } } : {},
        status ? { status } : {},
        season ? { season: { equals: season, mode: "insensitive" as const } } : {},
        condition ? { condition } : {},
      ],
    };

    const products = await db.product.findMany({
      where,
      include: {
        images: { orderBy: { order: "asc" } },
        variants: true,
        _count: { select: { listings: true } },
      },
      orderBy: { createdAt: "desc" },
      ...(limitNum  !== undefined && { take: limitNum }),
      ...(computedSkip !== undefined && { skip: computedSkip }),
    });

    // Si se pidió paginación, devolver envelope con total
    if (limitNum !== undefined) {
      const total = await db.product.count({ where });
      return NextResponse.json({ products, total, limit: limitNum, offset: computedSkip ?? 0 });
    }

    return NextResponse.json(products);
  } catch (error) {
    console.error("Error fetching products:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener productos" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = productSchema.parse(body);

    const product = await db.product.create({
      data: { ...data, season: normalizeSeason(data.season ?? "") },
      include: { images: true, variants: true },
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating product:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear producto" }, { status: 500 });
  }
}
