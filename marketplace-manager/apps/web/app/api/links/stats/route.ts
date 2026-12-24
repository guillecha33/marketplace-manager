/**
 * GET /api/links/stats → estadísticas del dashboard QR
 *
 * Query params:
 *   ?days=30 (default) — período de análisis
 *
 * Retorna:
 *   totalClicks, avgClicksPerDay, notFoundClicks, activeLinks,
 *   clicksByDay[], topLinks[], campaigns[]
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const days = Math.min(
      365,
      Math.max(1, parseInt(request.nextUrl.searchParams.get("days") ?? "30", 10))
    );

    const since = new Date();
    since.setDate(since.getDate() - days);

    const [
      activeLinks,
      totalClicksAgg,
      clicksByDay,
      topLinks,
      campaignData,
    ] = await Promise.all([
      db.shortLink.count({ where: { active: true } }),

      db.linkClick.count({ where: { createdAt: { gte: since } } }),

      db.$queryRaw<{ date: string; count: bigint }[]>`
        SELECT DATE("createdAt") as date, COUNT(*)::int as count
        FROM "link_clicks"
        WHERE "createdAt" >= ${since}
        GROUP BY DATE("createdAt")
        ORDER BY date ASC
      `,

      db.shortLink.findMany({
        where: { clicks: { gt: 0 } },
        orderBy: { clicks: "desc" },
        take: 5,
        select: { id: true, slug: true, title: true, clicks: true },
      }),

      db.shortLink.groupBy({
        by: ["campaign"],
        where: { campaign: { not: "" } },
        _count: { _all: true },
        _sum: { clicks: true },
      }),
    ]);

    const totalClicks = totalClicksAgg;
    const avgClicksPerDay = days > 0 ? Math.round((totalClicks / days) * 100) / 100 : 0;

    return NextResponse.json({
      totalClicks,
      avgClicksPerDay,
      notFoundClicks: 0,
      activeLinks,
      clicksByDay: clicksByDay.map((r) => ({
        date: String(r.date).slice(0, 10),
        count: Number(r.count),
      })),
      topLinks: topLinks.map((l) => ({
        id: l.id,
        slug: l.slug,
        title: l.title,
        clicks: l.clicks,
      })),
      campaigns: campaignData.map((c) => ({
        campaign: c.campaign,
        linkCount: c._count._all,
        clicks: c._sum.clicks ?? 0,
      })),
    });
  } catch (error) {
    console.error("Error stats dashboard:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener estadísticas" }, { status: 500 });
  }
}
