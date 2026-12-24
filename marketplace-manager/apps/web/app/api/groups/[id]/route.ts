import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const updateGroupSchema = z.object({
  name: z.string().min(1).optional(),
  fbUrl: z.string().url().optional(),
  city: z.string().optional(),
  categories: z.string().optional(),
  rules: z.string().optional(),
  active: z.boolean().optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;

    const group = await db.group.findUnique({
      where: { id },
      include: {
        listings: {
          include: {
            listing: {
              include: {
                product: {
                  include: { images: { where: { isCover: true } } },
                },
                draft: true,
              },
            },
          },
          orderBy: { sharedAt: "desc" },
        },
      },
    });

    if (!group) {
      return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
    }

    return NextResponse.json(group);
  } catch (error) {
    console.error("Error fetching group:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener grupo" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const body = await request.json();
    const data = updateGroupSchema.parse(body);
    const group = await db.group.update({ where: { id }, data });
    return NextResponse.json(group);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error updating group:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar grupo" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const deleted = await db.group.deleteMany({ where: { id } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting group:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar grupo" }, { status: 500 });
  }
}
