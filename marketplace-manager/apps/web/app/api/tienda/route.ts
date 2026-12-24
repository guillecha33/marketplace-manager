/**
 * GET /api/tienda — Catálogo público de productos activos.
 *
 * Query params:
 *   ?category  — filtrar por categoría exacta
 *   ?season    — filtrar por temporada exacta
 *   ?search    — búsqueda por título (ILIKE)
 *   ?page      — página (default 1)
 *   ?limit     — productos por página (default 20, max 100)
 *
 * Público — sin autenticación.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const url = req.nextUrl;
    const category = url.searchParams.get("category") || undefined;
    const season = url.searchParams.get("season") || undefined;
    const search = url.searchParams.get("search") || undefined;
    const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") ?? "20", 10) || 20));

    // Base filter: active, not deleted, in stock
    const where: Record<string, unknown> = {
      status: "ACTIVE",
      deletedAt: null,
      stock: { gt: 0 },
    };

    if (category) where.category = category;
    if (season) where.season = season;
    if (search) {
      where.title = { contains: search, mode: "insensitive" };
    }

    // Fetch products + total in parallel
    const [products, total, categoriesRaw, seasonsRaw] = await Promise.all([
      db.product.findMany({
        where,
        select: {
          id: true,
          title: true,
          price: true,
          salePrice: true,
          category: true,
          season: true,
          condition: true,
          images: {
            where: { isCover: true },
            select: { url: true },
            take: 1,
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.product.count({ where }),
      // Distinct categories from active products
      db.product.findMany({
        where: { status: "ACTIVE", deletedAt: null, stock: { gt: 0 } },
        select: { category: true },
        distinct: ["category"],
        orderBy: { category: "asc" },
      }),
      // Distinct seasons from active products
      db.product.findMany({
        where: { status: "ACTIVE", deletedAt: null, stock: { gt: 0 }, season: { not: "" } },
        select: { season: true },
        distinct: ["season"],
        orderBy: { season: "asc" },
      }),
    ]);

    const formatted = products.map((p) => ({
      id: p.id,
      title: p.title,
      price: p.price,
      salePrice: p.salePrice,
      category: p.category,
      season: p.season,
      condition: p.condition,
      coverImage: p.images[0] ? { url: p.images[0].url } : null,
    }));

    return NextResponse.json({
      products: formatted,
      total,
      page,
      pages: Math.ceil(total / limit),
      categories: categoriesRaw.map((c) => c.category),
      seasons: seasonsRaw.map((s) => s.season),
    });
  } catch (error) {
    console.error("[GET /api/tienda]", error);
    return NextResponse.json({ error: "Error al cargar productos" }, { status: 500 });
  }
}
