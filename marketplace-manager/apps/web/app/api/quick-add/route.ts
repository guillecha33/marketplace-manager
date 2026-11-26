import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { z } from "zod";
import { createQuickProduct, quickProductSchema } from "@/lib/product-service";
import { db } from "@/lib/db";

/** GET /api/quick-add?sku=X — verifica si un SKU está disponible */
export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const sku = new URL(request.url).searchParams.get("sku")?.trim();
  if (!sku) {
    return NextResponse.json({ error: "sku requerido" }, { status: 400 });
  }
  const existing = await db.product.findUnique({ where: { sku }, select: { id: true } });
  return NextResponse.json({ available: !existing });
}

/** POST /api/quick-add — crea producto con variantes */
export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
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
