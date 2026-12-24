import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const deleted = await db.template.deleteMany({ where: { id } });
    if (deleted.count === 0) {
      return NextResponse.json({ error: "Plantilla no encontrada" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting template:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar plantilla" }, { status: 500 });
  }
}
