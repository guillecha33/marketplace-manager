/**
 * GET /api/products/export — exportar catálogo completo como CSV
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

function esc(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category") || "";
    const status = searchParams.get("status") || "";
    const season = searchParams.get("season") || "";

    const where: Record<string, unknown> = { deletedAt: null };
    if (category) where.category = category;
    if (status) where.status = status;
    if (season) where.season = { equals: season, mode: "insensitive" };

    const products = await db.product.findMany({
      where,
      include: {
        variants: { select: { size: true, color: true, stock: true } },
        _count: { select: { listings: true, drafts: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const BOM = "\uFEFF";
    const headers = [
      "SKU", "Título", "Categoría", "Temporada", "Condición",
      "Precio", "Oferta", "Costo", "Margen",
      "Stock", "Umbral", "Estado",
      "Variantes", "Tallas",
      "Publicaciones", "Borradores",
      "Creado",
    ];

    const rows = products.map((p) => {
      const effective = p.salePrice ?? p.price;
      const margin = p.costPrice ? ((effective - p.costPrice) / effective * 100).toFixed(1) + "%" : "";
      const sizes = p.variants.map((v) => v.size).filter(Boolean).join(", ");

      return [
        esc(p.sku),
        esc(p.title),
        esc(p.category),
        esc(p.season),
        esc(p.condition === "used" ? "Usado" : "Nuevo"),
        esc(p.price),
        esc(p.salePrice),
        esc(p.costPrice),
        esc(margin),
        esc(p.stock),
        esc(p.lowStockThreshold),
        esc(p.status),
        esc(p.variants.length),
        esc(sizes),
        esc(p._count.listings),
        esc(p._count.drafts),
        esc(p.createdAt.toISOString().split("T")[0]),
      ].join(",");
    });

    const csv = BOM + headers.join(",") + "\n" + rows.join("\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="catalogo-${new Date().toISOString().split("T")[0]}.csv"`,
      },
    });
  } catch (error) {
    console.error("Error exporting:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al exportar" }, { status: 500 });
  }
}
