/**
 * GET /api/mobile/products
 * Catálogo paginado y buscable para la APK móvil.
 * Autenticación: Bearer token (Authorization: Bearer {token})
 *
 * Query params:
 *   search    — texto libre (título, SKU, descripción)
 *   category  — categoría exacta (ej. "Disfraces", "Accesorios", "Calzado")
 *   page      — número de página (default 1)
 *   limit     — resultados por página (default 20, máximo 50)
 *
 * Solo devuelve productos no eliminados y no DRAFT.
 * Incluye la imagen de portada (isCover=true o primer orden).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { extractBearerToken, hashToken } from "@/lib/mobile-auth";

const LAST_SEEN_INTERVAL_MS = 60_000; // 1 minuto
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

async function authenticateMobile(request: NextRequest) {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token) return null;
  const tokenHash = hashToken(token);
  const device = await db.mobileDevice.findFirst({
    where: { tokenHash, revokedAt: null },
    select: { id: true, lastSeenAt: true },
  });
  if (!device) return null;
  // Actualizar lastSeenAt de forma no bloqueante (máximo 1 vez por minuto)
  if (
    !device.lastSeenAt ||
    Date.now() - device.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS
  ) {
    db.mobileDevice
      .update({ where: { id: device.id }, data: { lastSeenAt: new Date() } })
      .catch(() => {});
  }
  return device;
}

export async function GET(request: NextRequest) {
  const device = await authenticateMobile(request);
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const search   = searchParams.get("search")?.trim() ?? "";
  const category = searchParams.get("category")?.trim() ?? "";
  const page  = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, parseInt(searchParams.get("limit") ?? String(DEFAULT_PAGE_SIZE), 10))
  );
  const skip = (page - 1) * limit;

  const where = {
    deletedAt: null,
    status: { not: "DRAFT" },
    ...(category ? { category: { equals: category, mode: "insensitive" as const } } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { sku: { contains: search, mode: "insensitive" as const } },
            { description: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [products, total] = await db.$transaction([
    db.product.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      select: {
        id: true,
        sku: true,
        title: true,
        price: true,
        salePrice: true,
        status: true,
        stock: true,
        images: {
          where: { OR: [{ isCover: true }, { order: 0 }] },
          orderBy: [{ isCover: "desc" }, { order: "asc" }],
          take: 1,
          select: { url: true, provider: true, key: true },
        },
      },
    }),
    db.product.count({ where }),
  ]);

  const items = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    title: p.title,
    price: p.price,
    salePrice: p.salePrice,
    status: p.status,
    stock: p.stock,
    coverImage: p.images[0] ?? null,
  }));

  return NextResponse.json({
    products: items,
    total,
    page,
    pages: Math.ceil(total / limit),
    limit,
  });
}
