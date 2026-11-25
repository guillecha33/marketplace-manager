/**
 * PUT /api/showcase/slides/reorder
 * Reordena slides de la presentación global.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const reorderSchema = z.object({
  moves: z.array(z.object({ slideId: z.string(), order: z.number().int().min(0) })),
});

export async function PUT(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { moves } = reorderSchema.parse(await request.json());

    await Promise.all(
      moves.map(({ slideId, order }) =>
        db.slide.update({ where: { id: slideId }, data: { order } })
      )
    );

    return NextResponse.json({ updated: moves.length });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al reordenar:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al reordenar diapositivas" }, { status: 500 });
  }
}
