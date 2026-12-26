import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const draftSchema = z.object({
  productId: z.string(),
  title: z.string().min(1),
  description: z.string().min(1),
  templateId: z.string().optional().nullable(),
  platform: z.enum(["facebook", "mercadolibre", "web", "general"]).optional().default("facebook"),
});

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId");

    const drafts = await db.listingDraft.findMany({
      where: productId ? { productId } : {},
      include: {
        product: {
          include: {
            images: { where: { isCover: true } },
            listings: { select: { status: true }, orderBy: { createdAt: "desc" }, take: 5 },
          },
        },
        template: true,
      },
      orderBy: { generatedAt: "desc" },
    });

    return NextResponse.json(drafts);
  } catch (error) {
    console.error("Error fetching drafts:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener borradores" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const body = await request.json();
    const data = draftSchema.parse(body);

    const draft = await db.listingDraft.create({
      data,
      include: {
        product: {
          include: { images: { where: { isCover: true } } },
        },
        template: true,
      },
    });

    return NextResponse.json(draft, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating draft:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear borrador" }, { status: 500 });
  }
}
