import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const VALID_PLATFORMS = ["facebook", "mercadolibre", "web"] as const;

const queueSchema = z.object({
  productId: z.string().min(1),
  draftId: z.string().optional().nullable(),
  platform: z.enum(VALID_PLATFORMS),
  scheduledAt: z.string().datetime().optional().nullable(),
  notes: z.string().optional().default(""),
});

/** GET /api/publish-queue — listar cola de publicaciones */
export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "";
    const platform = searchParams.get("platform") || "";
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10)));

    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (platform && VALID_PLATFORMS.includes(platform as typeof VALID_PLATFORMS[number])) {
      where.platform = platform;
    }

    const [items, total] = await Promise.all([
      db.publishQueue.findMany({
        where,
        include: {
          product: {
            select: {
              id: true,
              title: true,
              sku: true,
              price: true,
              images: { where: { isCover: true }, take: 1 },
            },
          },
          draft: { select: { id: true, title: true } },
          createdBy: { select: { name: true } },
        },
        orderBy: [
          { scheduledAt: "asc" },
          { createdAt: "desc" },
        ],
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.publishQueue.count({ where }),
    ]);

    // Conteos por status
    const counts = await db.publishQueue.groupBy({
      by: ["status"],
      _count: true,
    });
    const statusCounts: Record<string, number> = {};
    for (const c of counts) {
      statusCounts[c.status] = c._count;
    }

    return NextResponse.json({ items, total, page, limit, totalPages: Math.ceil(total / limit), counts: statusCounts });
  } catch (error) {
    console.error("Error fetching publish queue:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener la cola" }, { status: 500 });
  }
}

/** POST /api/publish-queue — agregar a cola */
export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;

  try {
    const body = await request.json();
    const data = queueSchema.parse(body);

    // Verificar que el producto existe
    const product = await db.product.findUnique({
      where: { id: data.productId },
      select: { id: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    // Verificar duplicados en la cola
    const existing = await db.publishQueue.findFirst({
      where: {
        productId: data.productId,
        platform: data.platform,
        status: { in: ["queued", "ready"] },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Este producto ya está en la cola para ${data.platform}`, duplicate: true },
        { status: 409 }
      );
    }

    const item = await db.publishQueue.create({
      data: {
        productId: data.productId,
        draftId: data.draftId || null,
        platform: data.platform,
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
        notes: data.notes,
        createdById: userId,
      },
      include: {
        product: { select: { id: true, title: true, sku: true } },
        draft: { select: { id: true, title: true } },
      },
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error adding to publish queue:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al agregar a la cola" }, { status: 500 });
  }
}
