import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const updateSchema = z.object({
  fbUrl: z.string().url().optional().nullable(),
  externalUrl: z.string().url().optional().nullable(),
  platform: z.enum(["facebook", "mercadolibre", "web", "other"]).optional(),
  status: z.enum(["PENDING", "PUBLISHED", "PAUSED", "SOLD", "NEEDS_UPDATE"]).optional(),
  publishedAt: z.string().datetime().optional().nullable(),
  confirmedAt: z.string().datetime().optional().nullable(),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;
  try {
    const { id } = await params;
    const body = await request.json();
    const data = updateSchema.parse(body);

    // Cargar estado anterior para detectar confirmación de publicación
    const previous = await db.listing.findUnique({ where: { id }, select: { status: true, productId: true } });
    if (!previous) return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });

    // If confirming as published, set confirmedAt
    const updateData: Record<string, unknown> = { ...data };
    if (data.status === "PUBLISHED" && !data.confirmedAt) {
      updateData.confirmedAt = new Date().toISOString();
      updateData.publishedAt = new Date().toISOString();
    }

    const listing = await db.listing.update({
      where: { id },
      data: updateData,
      include: {
        product: {
          include: { images: { where: { isCover: true } } },
        },
        draft: true,
      },
    });

    // Auditoría: registrar confirmación de publicación
    if (previous && data.status === "PUBLISHED" && previous.status !== "PUBLISHED") {
      await db.productAuditLog.create({
        data: {
          productId: previous.productId,
          userId,
          action: "confirm_publish",
          oldValue: JSON.stringify({ listingStatus: previous.status }),
          newValue: JSON.stringify({ listingId: id, listingStatus: "PUBLISHED" }),
        },
      });
    }

    return NextResponse.json(listing);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error updating listing:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar publicación" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const result = await db.listing.deleteMany({ where: { id } });
    if (result.count === 0) {
      return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting listing:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar publicación" }, { status: 500 });
  }
}
