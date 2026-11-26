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
