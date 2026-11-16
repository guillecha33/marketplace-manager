import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createQuickProduct, quickProductSchema } from "@/lib/product-service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const result = await createQuickProduct(quickProductSchema.parse(body));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("quick-add error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear producto" }, { status: 500 });
  }
}
