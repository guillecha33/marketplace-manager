import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";

const listingSchema = z.object({
  productId: z.string(),
  draftId: z.string().optional().nullable(),
  fbUrl: z.string().url().optional().nullable(),
  status: z.enum(["PENDING", "PUBLISHED", "PAUSED", "SOLD", "NEEDS_UPDATE"]).optional().default("PENDING"),
});

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");

    const listings = await db.listing.findMany({
      where: {
        AND: [
          status ? { status } : {},
          dateFrom ? { createdAt: { gte: new Date(dateFrom) } } : {},
          dateTo ? { createdAt: { lte: new Date(dateTo) } } : {},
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

    return NextResponse.json(listings);
  } catch (error) {
    console.error("Error fetching listings:", error);
    return NextResponse.json({ error: "Error al obtener publicaciones" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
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

    return NextResponse.json(listing, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating listing:", error);
    return NextResponse.json({ error: "Error al crear publicación" }, { status: 500 });
  }
}
