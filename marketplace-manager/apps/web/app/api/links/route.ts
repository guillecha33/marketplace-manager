/**
 * GET  /api/links  → listar enlaces con paginación y filtros
 * POST /api/links  → crear nuevo enlace corto
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const SLUG_REGEX = /^[a-z0-9_-]+$/;

const createLinkSchema = z.object({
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
    }),
  title: z.string().max(200).optional(),
  type: z
    .enum(["promocion", "evento", "producto", "redes", "tienda", "otro"])
    .default("otro"),
  campaign: z.string().max(200).optional(),
  utmSource: z.string().max(200).optional(),
  utmMedium: z.string().max(200).optional(),
  utmContent: z.string().max(200).optional(),
  utmTerm: z.string().max(200).optional(),
  expiresAt: z.string().datetime().optional(),
});

function generateSlug(title?: string): string {
  if (title) {
    const base = title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50);
    if (base.length >= 3) {
      const suffix = Math.random().toString(36).slice(2, 5);
      return `${base}-${suffix}`;
    }
  }
  return Math.random().toString(36).slice(2, 8);
}

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10)));
    const search = searchParams.get("search") ?? "";
    const type = searchParams.get("type") ?? "";
    const campaign = searchParams.get("campaign") ?? "";

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { slug: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
        { destination: { contains: search, mode: "insensitive" } },
      ];
    }
    if (type) where.type = type;
    if (campaign) where.campaign = campaign;

    const [links, total] = await Promise.all([
      db.shortLink.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          slug: true,
          destination: true,
          title: true,
          type: true,
          campaign: true,
          active: true,
          expiresAt: true,
          clicks: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      db.shortLink.count({ where }),
    ]);

    return NextResponse.json({
      links,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Error al listar links:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al listar enlaces" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createLinkSchema.parse(body);

    // Generate or validate slug
    let slug = data.slug ?? generateSlug(data.title);

    // Ensure slug uniqueness
    const existing = await db.shortLink.findUnique({ where: { slug } });
    if (existing) {
      if (data.slug) {
        return NextResponse.json(
          { error: `El slug "${slug}" ya está en uso` },
          { status: 409 }
        );
      }
      // Auto-generated slug collision — append random chars
      slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
    }

    const userId = (s as { user: { id?: string } }).user.id ?? null;

    const link = await db.shortLink.create({
      data: {
        slug,
        destination: data.destination,
        title: data.title ?? "",
        type: data.type,
        campaign: data.campaign ?? "",
        utmSource: data.utmSource ?? "",
        utmMedium: data.utmMedium ?? "",
        utmContent: data.utmContent ?? "",
        utmTerm: data.utmTerm ?? "",
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        createdById: userId,
      },
    });

    return NextResponse.json(link, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear link:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear enlace" }, { status: 500 });
  }
}
