/**
 * GET /api/mobile/products/[id]
 * Detalle de producto + mejor borrador disponible.
 * Autenticación: Bearer token (Authorization: Bearer {token})
 *
 * Criterio determinista de selección de borrador:
 *   1. Si hay borradores, seleccionar el más reciente (generatedAt DESC).
 *   2. Si no hay borradores, devolver draft: null y hasDraft: false.
 *
 * El cliente debe mostrar product.title/description con advertencia cuando hasDraft=false.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateMobileDevice } from "@/lib/mobile-api-auth";

const LAST_SEEN_INTERVAL_MS = 60_000;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const device = await authenticateMobileDevice(request.headers.get("authorization"));
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  // Actualizar lastSeenAt de forma diferida (máx. una vez cada 60s por dispositivo)
  if (!device.lastSeenAt || Date.now() - device.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    db.mobileDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }

  const { id } = await params;

  const product = await db.product.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      sku: true,
      title: true,
      description: true,
      price: true,
      salePrice: true,
      status: true,
      stock: true,
      condition: true,
      category: true,
      season: true,
      tags: true,
      images: {
        orderBy: [{ isCover: "desc" }, { order: "asc" }],
        select: {
          id: true,
          url: true,
          isCover: true,
          order: true,
          provider: true,
          key: true,
        },
      },
      variants: {
        select: {
          id: true,
          size: true,
          color: true,
          stock: true,
        },
        orderBy: { size: "asc" },
      },
      drafts: {
        orderBy: { generatedAt: "desc" },
        take: 1,
        select: {
          id: true,
          title: true,
          description: true,
          generatedAt: true,
        },
      },
    },
  });

  if (!product) {
    return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
  }

  const draft = product.drafts[0] ?? null;

  return NextResponse.json({
    id: product.id,
    sku: product.sku,
    title: product.title,
    description: product.description,
    price: product.price,
    salePrice: product.salePrice,
    status: product.status,
    stock: product.stock,
    condition: product.condition,
    category: product.category,
    season: product.season,
    tags: product.tags,
    images: product.images,
    variants: product.variants,
    draft: draft
      ? {
          id: draft.id,
          title: draft.title,
          description: draft.description,
          generatedAt: draft.generatedAt,
        }
      : null,
    // Si no hay draft, el cliente muestra product.title/description con advertencia
    hasDraft: draft !== null,
  });
}
