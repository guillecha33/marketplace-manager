/**
 * GET  /api/channel-prices?productId=X — precios por canal de un producto
 * POST /api/channel-prices — crear/actualizar precio por canal (upsert)
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const PLATFORMS = ["facebook", "mercadolibre", "web", "wholesale"] as const;

const upsertSchema = z.object({
  productId: z.string().min(1),
  platform: z.enum(PLATFORMS),
  price: z.number().positive(),
  salePrice: z.number().positive().optional().nullable(),
  notes: z.string().optional().default(""),
});

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const productId = new URL(request.url).searchParams.get("productId");
    if (!productId) {
      return NextResponse.json({ error: "productId requerido" }, { status: 400 });
    }

    const prices = await db.channelPrice.findMany({
      where: { productId },
      orderBy: { platform: "asc" },
    });

    // También obtener comisiones para calcular rentabilidad
    const commissions = await db.channelCommission.findMany({
      where: { active: true },
    });

    // Obtener costPrice del producto
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { price: true, salePrice: true, costPrice: true },
    });

    return NextResponse.json({ prices, commissions, product });
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = upsertSchema.parse(body);

    const channelPrice = await db.channelPrice.upsert({
      where: {
        productId_platform: {
          productId: data.productId,
          platform: data.platform,
        },
      },
      update: {
        price: data.price,
        salePrice: data.salePrice ?? null,
        notes: data.notes,
      },
      create: {
        productId: data.productId,
        platform: data.platform,
        price: data.price,
        salePrice: data.salePrice ?? null,
        notes: data.notes,
      },
    });

    return NextResponse.json(channelPrice, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
