import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const groupSchema = z.object({
  name: z.string().min(1),
  fbUrl: z.string().url(),
  city: z.string().optional().default(""),
  categories: z.string().optional().default(""),
  rules: z.string().optional().default(""),
  active: z.boolean().optional().default(true),
});

export async function GET(_req: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const groups = await db.group.findMany({
      include: {
        _count: { select: { listings: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(groups);
  } catch (error) {
    console.error("Error fetching groups:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener grupos" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const body = await request.json();
    const data = groupSchema.parse(body);

    const group = await db.group.create({ data });
    return NextResponse.json(group, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating group:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear grupo" }, { status: 500 });
  }
}
