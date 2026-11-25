/**
 * DELETE /api/showcase/devices/[id]  → revocar dispositivo (eliminar)
 * PATCH  /api/showcase/devices/[id]  → actualizar nombre del dispositivo
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const patchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  active: z.boolean().optional(),
});

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await params;
  const device = await db.displayDevice.findUnique({ where: { id } });
  if (!device) {
    return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
  }

  await db.displayDevice.delete({ where: { id } });
  return NextResponse.json({ success: true });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const data = patchSchema.parse(await request.json());

    const device = await db.displayDevice.findUnique({ where: { id } });
    if (!device) {
      return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
    }

    const updated = await db.displayDevice.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        active: true,
        lastSeenAt: true,
        presentationId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar dispositivo:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar dispositivo" }, { status: 500 });
  }
}
