/**
 * GET    /api/links/[id]  → detalle de enlace con clicks recientes
 * PUT    /api/links/[id]  → actualizar enlace
 * DELETE /api/links/[id]  → eliminar enlace y sus clicks
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const SLUG_REGEX = /^[a-z0-9_-]+$/;

const updateLinkSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(SLUG_REGEX, "Solo letras minúsculas, números, guiones y guiones bajos")
    .optional(),
  destination: z
    .string()
    .url("URL de destino inválida")
    .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
      message: "La URL debe comenzar con http:// o https://",
    })
    .optional(),
  title: z.string().max(200).optional(),
  type: z
    .enum(["promocion", "evento", "producto", "redes", "tienda", "otro"])
    .optional(),
  campaign: z.string().max(200).optional(),
  utmSource: z.string().max(200).optional(),
  utmMedium: z.string().max(200).optional(),
  utmContent: z.string().max(200).optional(),
  utmTerm: z.string().max(200).optional(),
  active: z.boolean().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const link = await db.shortLink.findUnique({
      where: { id },
      include: {
        clickLogs: {
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            referer: true,
            device: true,
            createdAt: true,
          },
        },
      },
    });

    if (!link) {
      return NextResponse.json({ error: "Enlace no encontrado" }, { status: 404 });
    }

    return NextResponse.json(link);
  } catch (error) {
    console.error("Error al obtener link:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener enlace" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const data = updateLinkSchema.parse(body);

    // Check link exists
    const existing = await db.shortLink.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Enlace no encontrado" }, { status: 404 });
    }

    // Check slug uniqueness if changed
    if (data.slug && data.slug !== existing.slug) {
      const slugTaken = await db.shortLink.findUnique({ where: { slug: data.slug } });
      if (slugTaken) {
        return NextResponse.json(
          { error: `El slug "${data.slug}" ya está en uso` },
          { status: 409 }
        );
      }
    }

    const updateData: Record<string, unknown> = {};
    if (data.slug !== undefined) updateData.slug = data.slug;
    if (data.destination !== undefined) updateData.destination = data.destination;
    if (data.title !== undefined) updateData.title = data.title;
    if (data.type !== undefined) updateData.type = data.type;
    if (data.campaign !== undefined) updateData.campaign = data.campaign;
    if (data.utmSource !== undefined) updateData.utmSource = data.utmSource;
    if (data.utmMedium !== undefined) updateData.utmMedium = data.utmMedium;
    if (data.utmContent !== undefined) updateData.utmContent = data.utmContent;
    if (data.utmTerm !== undefined) updateData.utmTerm = data.utmTerm;
    if (data.active !== undefined) updateData.active = data.active;
    if (data.expiresAt !== undefined) {
      updateData.expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    }

    const link = await db.shortLink.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(link);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar link:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar enlace" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;
    const existing = await db.shortLink.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Enlace no encontrado" }, { status: 404 });
    }

    // Cascade delete handles click logs
    await db.shortLink.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error al eliminar link:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar enlace" }, { status: 500 });
  }
}
