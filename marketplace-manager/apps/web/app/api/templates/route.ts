import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const templateSchema = z.object({
  name: z.string().min(1),
  titleTpl: z.string().min(1),
  descTpl: z.string().min(1),
  category: z.string().optional().default("general"),
});

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const templates = await db.template.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(templates);
  } catch (error) {
    console.error("Error fetching templates:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener plantillas" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const body = await request.json();
    const data = templateSchema.parse(body);

    const template = await db.template.create({ data });
    return NextResponse.json(template, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating template:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear plantilla" }, { status: 500 });
  }
}
