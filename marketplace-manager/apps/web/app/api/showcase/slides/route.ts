/**
 * GET  /api/showcase/slides  → listar slides de la presentación global
 * POST /api/showcase/slides  → crear slide (product o image)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { getOrCreatePresentation } from "@/lib/showcase-db";
import { z } from "zod";

const createSlideSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("product"),
    productId: z.string().min(1),
    durationMs: z.number().int().min(1000).max(300_000).optional(),
    active: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("image"),
    imageUrl: z.string().min(1),
    imageKey: z.string().min(1),
    imageProvider: z.enum(["local", "spaces"]),
    imageCaption: z.string().max(200).optional(),
    durationMs: z.number().int().min(1000).max(300_000).optional(),
    active: z.boolean().optional(),
  }),
]);

export async function GET(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const presentation = await getOrCreatePresentation();
  const slides = await db.slide.findMany({
    where: { presentationId: presentation.id },
    orderBy: { order: "asc" },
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

  return NextResponse.json({ presentationId: presentation.id, slides });
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createSlideSchema.parse(body);

    const presentation = await getOrCreatePresentation();

    // Determinar el siguiente orden
    const maxOrder = await db.slide.aggregate({
      where: { presentationId: presentation.id },
      _max: { order: true },
    });
    const nextOrder = (maxOrder._max.order ?? -1) + 1;

    const slide = await db.slide.create({
      data: {
        presentationId: presentation.id,
        type: data.type,
        order: nextOrder,
        durationMs: data.durationMs ?? 10_000,
        active: data.active ?? true,
        ...(data.type === "product"
          ? { productId: data.productId }
          : {
              imageUrl: data.imageUrl,
              imageKey: data.imageKey,
              imageProvider: data.imageProvider,
              imageCaption: data.imageCaption,
            }),
      },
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

    return NextResponse.json(slide, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear slide:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear diapositiva" }, { status: 500 });
  }
}
