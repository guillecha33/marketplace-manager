import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const updateSchema = z.object({
  status: z.enum(["queued", "ready", "published", "failed", "cancelled"]).optional(),
  resultUrl: z.string().url().optional().nullable(),
  notes: z.string().optional(),
  scheduledAt: z.string().datetime().optional().nullable(),
});

/** PATCH /api/publish-queue/[id] — actualizar estado */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = updateSchema.parse(body);

    const existing = await db.publishQueue.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Item no encontrado" }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    if (data.status !== undefined) updateData.status = data.status;
    if (data.resultUrl !== undefined) updateData.resultUrl = data.resultUrl;
    if (data.notes !== undefined) updateData.notes = data.notes;
    if (data.scheduledAt !== undefined) {
      updateData.scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : null;
    }

    const item = await db.publishQueue.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(item);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error updating queue item:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar" }, { status: 500 });
  }
}

/** DELETE /api/publish-queue/[id] — eliminar de la cola */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const { count } = await db.publishQueue.deleteMany({ where: { id } });
    if (count === 0) {
      return NextResponse.json({ error: "Item no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting queue item:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar" }, { status: 500 });
  }
}
