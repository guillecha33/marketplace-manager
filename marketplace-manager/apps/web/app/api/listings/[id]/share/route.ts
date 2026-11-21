import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const shareSchema = z.object({
  groupId: z.string().min(1),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const body = await request.json();
    const { groupId } = shareSchema.parse(body);

    // Validate listing exists
    const listing = await db.listing.findUnique({ where: { id } });
    if (!listing) {
      return NextResponse.json({ error: "Publicación no encontrada" }, { status: 404 });
    }

    // Validate group exists
    const group = await db.group.findUnique({ where: { id: groupId } });
    if (!group) {
      return NextResponse.json({ error: "Grupo no encontrado" }, { status: 404 });
    }

    // Upsert ListingGroup
    const existing = await db.listingGroup.findFirst({
      where: { listingId: id, groupId },
    });

    let listingGroup;
    if (existing) {
      listingGroup = await db.listingGroup.update({
        where: { id: existing.id },
        data: { sharedAt: new Date(), status: "SHARED" },
      });
    } else {
      listingGroup = await db.listingGroup.create({
        data: { listingId: id, groupId, sharedAt: new Date(), status: "SHARED" },
      });
    }

    return NextResponse.json(listingGroup, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error sharing listing:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al compartir publicación" }, { status: 500 });
  }
}
