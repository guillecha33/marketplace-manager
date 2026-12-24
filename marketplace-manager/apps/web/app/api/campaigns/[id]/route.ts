/**
 * GET    /api/campaigns/[id]  → detalle de campaña con productos
 * PUT    /api/campaigns/[id]  → actualizar campaña
 * DELETE /api/campaigns/[id]  → eliminar campaña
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

const updateCampaignSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  season: z.enum(SEASONS).optional(),
  status: z.enum(STATUSES).optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  budget: z.number().min(0).nullable().optional(),
  spent: z.number().min(0).optional(),
  notes: z.string().max(5000).optional(),
  productIds: z.array(z.string()).optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const campaign = await db.campaign.findUnique({
      where: { id },
      include: {
        products: {
          select: {
            id: true,
            productId: true,
            createdAt: true,
          },
        },
        createdBy: {
          select: { id: true, name: true },
        },
      },
    });

    if (!campaign) {
      return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 });
    }

    // Fetch product details for each associated product
    const productIds = campaign.products.map((p) => p.productId);
    const productDetails = productIds.length > 0
      ? await db.product.findMany({
          where: { id: { in: productIds } },
          select: {
            id: true,
            title: true,
            price: true,
            salePrice: true,
            category: true,
            images: {
              where: { isCover: true },
              select: { url: true },
              take: 1,
            },
          },
        })
      : [];

    const productsWithDetails = campaign.products.map((cp) => {
      const detail = productDetails.find((p) => p.id === cp.productId);
      return {
        ...cp,
        product: detail
          ? {
              id: detail.id,
              title: detail.title,
              price: detail.price,
              salePrice: detail.salePrice,
              category: detail.category,
              coverImage: detail.images[0]?.url ?? null,
            }
          : null,
      };
    });

    return NextResponse.json({
      ...campaign,
      products: productsWithDetails,
      productCount: campaign.products.length,
    });
  } catch (error) {
    console.error("Error al obtener campaña:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener campaña" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const data = updateCampaignSchema.parse(body);

    const existing = await db.campaign.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.season !== undefined) updateData.season = data.season;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.startsAt !== undefined) {
      updateData.startsAt = data.startsAt ? new Date(data.startsAt) : null;
    }
    if (data.endsAt !== undefined) {
      updateData.endsAt = data.endsAt ? new Date(data.endsAt) : null;
    }
    if (data.budget !== undefined) updateData.budget = data.budget;
    if (data.spent !== undefined) updateData.spent = data.spent;
    if (data.notes !== undefined) updateData.notes = data.notes;

    // Handle product associations if provided
    if (data.productIds !== undefined) {
      await db.campaignProduct.deleteMany({ where: { campaignId: id } });
      if (data.productIds.length > 0) {
        await db.campaignProduct.createMany({
          data: data.productIds.map((productId) => ({
            campaignId: id,
            productId,
          })),
        });
      }
    }

    const campaign = await db.campaign.update({
      where: { id },
      data: updateData,
      include: { _count: { select: { products: true } } },
    });

    return NextResponse.json({
      ...campaign,
      productCount: campaign._count.products,
      _count: undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar campaña:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar campaña" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const existing = await db.campaign.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 });
    }

    // Cascade delete handles campaign_products
    await db.campaign.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error al eliminar campaña:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar campaña" }, { status: 500 });
  }
}
