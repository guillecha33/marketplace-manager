/**
 * PUT    /api/showcase/slides/[slideId]  → actualizar slide
 * DELETE /api/showcase/slides/[slideId]  → eliminar slide (con limpieza de storage)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const updateSlideSchema = z.object({
  durationMs: z.number().int().min(1000).max(300_000).optional(),
  active: z.boolean().optional(),
  imageCaption: z.string().max(200).optional().nullable(),
  order: z.number().int().min(0).optional(),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slideId: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { slideId } = await params;
    const body = await request.json();
    const data = updateSlideSchema.parse(body);

    const existing = await db.slide.findUnique({ where: { id: slideId } });
    if (!existing) {
      return NextResponse.json({ error: "Diapositiva no encontrada" }, { status: 404 });
    }

    const updated = await db.slide.update({
      where: { id: slideId },
      data,
      include: {
        product: {
          select: {
            id: true,
            title: true,
            price: true,
            salePrice: true,
            images: {
              select: { url: true, isCover: true },
              orderBy: { order: "asc" },
              take: 1,
            },
          },
        },
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar slide:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar diapositiva" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ slideId: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { slideId } = await params;

    const slide = await db.slide.findUnique({ where: { id: slideId } });
    if (!slide) {
      return NextResponse.json({ error: "Diapositiva no encontrada" }, { status: 404 });
    }

    // Para slides de imagen: eliminación atómica con tarea de limpieza
    // Mismo patrón que /api/products/[id]/images DELETE
    if (slide.type === "image" && slide.imageKey) {
      await db.$transaction([
        db.pendingStorageCleanup.create({
          data: {
            key: slide.imageKey,
            provider: slide.imageProvider ?? "local",
            reason: "delete_pending",
          },
        }),
        db.slide.delete({ where: { id: slideId } }),
      ]);
    } else {
      await db.slide.delete({ where: { id: slideId } });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error al eliminar slide:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar diapositiva" }, { status: 500 });
  }
}
