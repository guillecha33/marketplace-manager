import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const draft = await db.listingDraft.findUnique({
      where: { id },
      include: {
        product: {
          include: { images: { where: { isCover: true } } },
        },
        template: true,
      },
    });

    if (!draft) {
      return NextResponse.json({ error: "Borrador no encontrado" }, { status: 404 });
    }

    return NextResponse.json(draft);
  } catch (error) {
    console.error("Error fetching draft:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener borrador" }, { status: 500 });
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
    const deleted = await db.listingDraft.deleteMany({ where: { id } });

    if (deleted.count === 0) {
      return NextResponse.json({ error: "Borrador no encontrado" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting draft:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar borrador" }, { status: 500 });
  }
}
