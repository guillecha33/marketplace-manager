/**
 * GET /api/links/[id]/stats → estadísticas de un enlace individual
 *
 * Retorna: clicks por día (últimos 30 días), total, desglose por dispositivo.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await context.params;

    const link = await db.shortLink.findUnique({
      where: { id },
      select: { id: true, slug: true, title: true, clicks: true },
    });

    if (!link) {
      return NextResponse.json({ error: "Enlace no encontrado" }, { status: 404 });
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [clicksByDay, deviceBreakdown] = await Promise.all([
      // Clicks agrupados por día
      db.$queryRaw<{ date: string; count: bigint }[]>`
        SELECT DATE("createdAt") as date, COUNT(*)::int as count
        FROM "link_clicks"
        WHERE "linkId" = ${id} AND "createdAt" >= ${thirtyDaysAgo}
        GROUP BY DATE("createdAt")
        ORDER BY date ASC
      `,
      // Desglose por dispositivo
      db.linkClick.groupBy({
        by: ["device"],
        where: { linkId: id },
        _count: { _all: true },
      }),
    ]);

    const devices = Object.fromEntries(
      deviceBreakdown.map((d) => [d.device ?? "unknown", d._count._all])
    );

    return NextResponse.json({
      linkId: link.id,
      slug: link.slug,
      title: link.title,
      totalClicks: link.clicks,
      clicksByDay: clicksByDay.map((r) => ({
        date: String(r.date).slice(0, 10),
        count: Number(r.count),
      })),
      devices,
    });
  } catch (error) {
    console.error("Error stats link:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener estadísticas" }, { status: 500 });
  }
}
