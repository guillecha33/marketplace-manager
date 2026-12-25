import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireRole } from "@/lib/api-auth";
import type { Session } from "next-auth";

/** GET /api/sync/logs — Logs de sincronización con paginación */
export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const { searchParams } = req.nextUrl;
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get("pageSize") ?? "50", 10)));
  const direction = searchParams.get("direction") || undefined;
  const operation = searchParams.get("operation") || undefined;

  const where = {
    ...(direction ? { direction } : {}),
    ...(operation ? { operation } : {}),
  };

  const [logs, total] = await Promise.all([
    db.syncLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.syncLog.count({ where }),
  ]);

  return NextResponse.json({
    logs,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}
