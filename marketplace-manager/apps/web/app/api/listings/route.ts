import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const listingSchema = z.object({
  productId: z.string(),
  draftId: z.string().optional().nullable(),
  fbUrl: z.string().url().optional().nullable(),
  status: z.enum(["PENDING", "PUBLISHED", "PAUSED", "SOLD", "NEEDS_UPDATE"]).optional().default("PENDING"),
});

function escapeCsvCell(value: string | number | null | undefined): string {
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
    const status = searchParams.get("status");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const season = searchParams.get("season");
    const format = searchParams.get("format");

    const parsedFrom = dateFrom ? new Date(dateFrom) : null;
    const parsedTo   = dateTo   ? new Date(dateTo)   : null;

    const listings = await db.listing.findMany({
      where: {
        AND: [
          status ? { status } : {},
          parsedFrom && !isNaN(parsedFrom.getTime()) ? { createdAt: { gte: parsedFrom } } : {},
          parsedTo   && !isNaN(parsedTo.getTime())   ? { createdAt: { lte: parsedTo   } } : {},
          season ? { product: { season: { equals: season, mode: "insensitive" as const } } } : {},
        ],
      },
      include: {
        product: {
          include: { images: { where: { isCover: true } } },
        },
        draft: true,
        groups: {
          include: { group: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (format === "csv") {
      const headers = [
        "ID",
        "Producto",
        "SKU",
        "Temporada",
        "Título del borrador",
        "Precio",
        "Estado",
        "URL Facebook",
        "Fecha publicación",
        "Fecha confirmación",
      ];

      const rows = listings.map((l) => [
        escapeCsvCell(l.id),
        escapeCsvCell(l.product.title),
        escapeCsvCell(l.product.sku),
        escapeCsvCell(l.product.season),
        escapeCsvCell(l.draft?.title),
        escapeCsvCell(l.product.price),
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

    return NextResponse.json(listings);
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

    return NextResponse.json(listing, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating listing:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear publicación" }, { status: 500 });
  }
}
