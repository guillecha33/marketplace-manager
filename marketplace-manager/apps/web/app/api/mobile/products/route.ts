/**
 * GET /api/mobile/products
 * Catálogo paginado y buscable para la APK móvil.
 * Autenticación: Bearer token (Authorization: Bearer {token})
 *
 * Query params:
 *   search    — texto libre (título, SKU, descripción)
 *   category  — categoría exacta (ej. "Disfraces", "Accesorios", "Calzado")
 *   season    — temporada exacta (ej. "Halloween", "Navidad")
 *   condition — "new" | "used" (opcional; sin valor → todos)
 *   status    — estado(s) separados por coma (ej. "ACTIVE,SOLD"). Solo acepta
 *               valores definidos en lib/product-statuses.ts. Valores desconocidos
 *               se ignoran; si ninguno es válido, se devuelve array vacío.
 *   page      — número de página (default 1)
 *   limit     — resultados por página (default 20, máximo 50)
 *
 * Solo devuelve productos no eliminados y no DRAFT.
 * Incluye la imagen de portada (isCover=true o primer orden).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isValidMobileStatus } from "@/lib/product-statuses";
import { authenticateMobileDevice } from "@/lib/mobile-api-auth";

const LAST_SEEN_INTERVAL_MS = 60_000;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

export async function GET(request: NextRequest) {
  const device = await authenticateMobileDevice(request.headers.get("authorization"));
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  // Actualizar lastSeenAt de forma diferida (máx. una vez cada 60s por dispositivo)
  if (!device.lastSeenAt || Date.now() - device.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    db.mobileDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }

  const { searchParams } = new URL(request.url);
  const search    = searchParams.get("search")?.trim() ?? "";
  const category  = searchParams.get("category")?.trim() ?? "";
  const season    = searchParams.get("season")?.trim() ?? "";
  const rawCondition = searchParams.get("condition")?.trim().toLowerCase() ?? "";
  const condition = rawCondition === "new" || rawCondition === "used" ? rawCondition : "";
  const rawPage  = parseInt(searchParams.get("page") ?? "1", 10);
  const rawLimit = parseInt(searchParams.get("limit") ?? String(DEFAULT_PAGE_SIZE), 10);
  const page  = Math.max(1, isNaN(rawPage)  ? 1 : rawPage);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, isNaN(rawLimit) ? DEFAULT_PAGE_SIZE : rawLimit));
  const skip = (page - 1) * limit;

  // Parsear y validar estados — rechazar valores desconocidos silenciosamente
  const rawStatuses = (searchParams.get("status") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && isValidMobileStatus(s));

  // Construir condición de status:
  //   - Si no hay filtro → excluir DRAFT (comportamiento original)
  //   - Si hay filtros válidos → aplicar IN (AND implícito con la exclusión de DRAFT)
  const statusCondition =
    rawStatuses.length > 0
      ? { in: rawStatuses }
      : { not: "DRAFT" };

  const where = {
    deletedAt: null,
    status: statusCondition,
    ...(category
      ? { category: { equals: category, mode: "insensitive" as const } }
      : {}),
    ...(season
      ? { season: { equals: season, mode: "insensitive" as const } }
      : {}),
    ...(condition ? { condition } : {}),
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
        condition: true,
        category: true,
        season: true,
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
    condition: p.condition,
    category: p.category,
    season: p.season,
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
