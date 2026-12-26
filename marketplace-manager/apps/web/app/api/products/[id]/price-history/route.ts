import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;

    const product = await db.product.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 50));

    const history = await db.priceHistory.findMany({
      where: { productId: id },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        changedBy: { select: { name: true } },
      },
    });

    return NextResponse.json(history);
  } catch (error) {
    console.error("Error fetching price history:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener historial" }, { status: 500 });
  }
}
