import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { createNotification } from "@/lib/notifications";

const listingSchema = z.object({
  productId: z.string(),
  draftId: z.string().optional().nullable(),
  fbUrl: z.string().url().optional().nullable(),
  externalUrl: z.string().url().optional().nullable(),
  platform: z.enum(["facebook", "mercadolibre", "web", "other"]).optional().default("facebook"),
  status: z.enum(["PENDING", "PUBLISHED", "PAUSED", "SOLD", "NEEDS_UPDATE"]).optional().default("PENDING"),
}).refine(
  (data) => {
    if (data.status !== "PUBLISHED") return true;
    // Para FB se requiere fbUrl; para otros se requiere externalUrl o fbUrl
    return (data.fbUrl && data.fbUrl.length > 0) || (data.externalUrl && data.externalUrl.length > 0);
  },
  { message: "Se requiere una URL de publicación para estado PUBLISHED", path: ["fbUrl"] }
);

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildCsvResponse(listings: any[]) {
  const headers = [
    "ID", "Producto", "SKU", "Categoría", "Temporada", "Condición",
    "Descripción", "Título del borrador", "Precio", "Costo", "Stock", "Estado",
    "URL Facebook", "Fecha publicación", "Fecha confirmación",
  ];

  const rows = listings.map((l) => [
    escapeCsvCell(l.id),
    escapeCsvCell(l.product.title),
    escapeCsvCell(l.product.sku),
    escapeCsvCell(l.product.category),
    escapeCsvCell(l.product.season),
    escapeCsvCell(l.product.condition === "used" ? "Usado" : "Nuevo"),
    escapeCsvCell(l.product.description),
    escapeCsvCell(l.draft?.title),
    escapeCsvCell(l.product.price),
    escapeCsvCell(l.product.costPrice),
    escapeCsvCell(l.product.stock),
    escapeCsvCell(l.status),
    escapeCsvCell(l.fbUrl),
    escapeCsvCell(l.publishedAt ? new Date(l.publishedAt).toISOString() : null),
    escapeCsvCell(l.confirmedAt ? new Date(l.confirmedAt).toISOString() : null),
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="inventario-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const season = searchParams.get("season");
    const format = searchParams.get("format");

    const parsedFrom = dateFrom ? new Date(dateFrom) : null;
    const parsedTo   = dateTo   ? new Date(dateTo)   : null;

    const where = {
      AND: [
        status ? { status } : {},
        parsedFrom && !isNaN(parsedFrom.getTime()) ? { createdAt: { gte: parsedFrom } } : {},
        parsedTo   && !isNaN(parsedTo.getTime())   ? { createdAt: { lte: parsedTo   } } : {},
        season ? { product: { season: { equals: season, mode: "insensitive" as const } } } : {},
      ],
    };

    const include = {
      product: {
        include: { images: { where: { isCover: true } } },
      },
      draft: true,
      groups: {
        include: { group: true },
      },
    };

    // CSV export: sin paginación (descarga completa)
    if (format === "csv") {
      const listings = await db.listing.findMany({ where, include, orderBy: { createdAt: "desc" } });
      return buildCsvResponse(listings);
    }

    // Paginación para JSON
    const DEFAULT_PAGE_SIZE = 20;
    const MAX_PAGE_SIZE = 100;
    const rawPage  = parseInt(searchParams.get("page") ?? "1", 10);
    const rawLimit = parseInt(searchParams.get("limit") ?? String(DEFAULT_PAGE_SIZE), 10);
    const page  = Math.max(1, isNaN(rawPage)  ? 1 : rawPage);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, isNaN(rawLimit) ? DEFAULT_PAGE_SIZE : rawLimit));
    const skip = (page - 1) * limit;

    const [listings, total] = await db.$transaction([
      db.listing.findMany({ where, include, orderBy: { createdAt: "desc" }, skip, take: limit }),
      db.listing.count({ where }),
    ]);

    return NextResponse.json({ listings, total, page, pages: Math.ceil(total / limit), limit });
  } catch (error) {
    console.error("Error fetching listings:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener publicaciones" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;
  try {
    const body = await request.json();
    const data = listingSchema.parse(body);

    // Detección de duplicados: verificar si ya existe un listing activo para el mismo producto+plataforma
    const platform = data.platform || "facebook";
    if (data.status === "PUBLISHED") {
      const existing = await db.listing.findFirst({
        where: {
          productId: data.productId,
          platform,
          status: { in: ["PUBLISHED", "PENDING"] },
        },
        select: { id: true, status: true, createdAt: true },
      });
      if (existing) {
        return NextResponse.json(
          {
            error: `Este producto ya tiene una publicación ${existing.status === "PUBLISHED" ? "activa" : "pendiente"} en ${platform}`,
            existingListingId: existing.id,
            duplicate: true,
          },
          { status: 409 }
        );
      }
    }

    const listing = await db.listing.create({
      data,
      include: {
        product: {
          include: { images: { where: { isCover: true } } },
        },
        draft: true,
      },
    });

    // Auditoría: registrar la publicación del producto
    await db.productAuditLog.create({
      data: {
        productId: data.productId,
        userId,
        action: "publish",
        oldValue: null,
        newValue: JSON.stringify({ listingId: listing.id, status: listing.status }),
      },
    });

    // Fire-and-forget: notificación de publicación
    if (data.status === "PUBLISHED") {
      const platformLabel = data.platform === "mercadolibre" ? "MercadoLibre" : data.platform === "web" ? "Tienda Web" : "Facebook";
      createNotification({
        type: "success",
        title: `Publicado en ${platformLabel}`,
        message: listing.product?.title ?? "",
        link: data.fbUrl || data.externalUrl || "/publisher",
      }).catch(() => {});
    }

    return NextResponse.json(listing, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating listing:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear publicación" }, { status: 500 });
  }
}
