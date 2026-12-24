/**
 * GET  /api/campaigns  → listar campañas con paginación y filtros
 * POST /api/campaigns  → crear nueva campaña
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const SEASONS = [
  "halloween",
  "navidad",
  "dia_muertos",
  "san_valentin",
  "regreso_clases",
  "verano",
  "custom",
] as const;

const STATUSES = ["draft", "active", "paused", "completed"] as const;

const createCampaignSchema = z.object({
  name: z.string().min(1, "El nombre es obligatorio").max(200),
  description: z.string().max(2000).optional(),
  season: z.enum(SEASONS).default("custom"),
  startsAt: z.string().datetime().optional().nullable(),
  endsAt: z.string().datetime().optional().nullable(),
  budget: z.number().min(0).optional().nullable(),
  notes: z.string().max(5000).optional(),
  productIds: z.array(z.string()).optional(),
});

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10)));
    const search = searchParams.get("search") ?? "";
    const statusFilter = searchParams.get("status") ?? "";

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ];
    }
    if (statusFilter && STATUSES.includes(statusFilter as (typeof STATUSES)[number])) {
      where.status = statusFilter;
    }

    const [campaigns, total] = await Promise.all([
      db.campaign.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { products: true } },
        },
      }),
      db.campaign.count({ where }),
    ]);

    const items = campaigns.map((c) => ({
      ...c,
      productCount: c._count.products,
      _count: undefined,
    }));

    return NextResponse.json({
      campaigns: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Error al listar campañas:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al listar campañas" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createCampaignSchema.parse(body);

    const userId = (s as { user: { id?: string } }).user.id ?? null;

    const campaign = await db.campaign.create({
      data: {
        name: data.name,
        description: data.description ?? "",
        season: data.season,
        startsAt: data.startsAt ? new Date(data.startsAt) : null,
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
        budget: data.budget ?? null,
        notes: data.notes ?? "",
        createdById: userId,
        ...(data.productIds?.length
          ? {
              products: {
                create: data.productIds.map((productId) => ({ productId })),
              },
            }
          : {}),
      },
      include: { _count: { select: { products: true } } },
    });

    return NextResponse.json(
      { ...campaign, productCount: campaign._count.products, _count: undefined },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear campaña:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear campaña" }, { status: 500 });
  }
}
