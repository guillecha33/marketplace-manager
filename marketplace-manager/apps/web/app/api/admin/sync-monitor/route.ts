/**
 * GET  /api/admin/sync-monitor — Estado de eventos de sincronización.
 * POST /api/admin/sync-monitor — Acciones: retry un evento, procesar pendientes.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { processSyncEvents } from "@/lib/sync-events";
import type { Session } from "next-auth";

export async function GET() {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const [events, pending, processing, done, failed, total] = await Promise.all([
    db.syncEvent.findMany({
      include: { product: { select: { title: true, disfracesMaryCopyId: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    db.syncEvent.count({ where: { status: "pending" } }),
    db.syncEvent.count({ where: { status: "processing" } }),
    db.syncEvent.count({ where: { status: "done" } }),
    db.syncEvent.count({ where: { status: "failed" } }),
    db.syncEvent.count(),
  ]);

  return NextResponse.json({
    events,
    stats: { pending, processing, done, failed, total },
  });
}

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const body = await req.json().catch(() => ({}));

  if (body.action === "retry" && body.eventId) {
    await db.syncEvent.update({
      where: { id: body.eventId },
      data: { status: "pending", attempts: 0, lastError: null, nextRetryAt: null, lockedAt: null, lockedBy: null },
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "process") {
    const result = await processSyncEvents();
    return NextResponse.json({ ok: true, result });
  }

  return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
}
