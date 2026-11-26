/**
 * GET  /api/admin/storage-cleanup            — lista tareas de limpieza pendientes
 * POST /api/admin/storage-cleanup            — ejecuta un ciclo de reintentos
 * GET  /api/admin/storage-cleanup/reconcile  — informe de auditoría (ver reconcile/route.ts)
 *
 * Solo accesible para ADMIN autenticados.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { runPendingCleanups } from "@/lib/storage-cleanup";

export async function GET(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const authErr = requireRole(s, "ADMIN");
  if (authErr) return authErr;

  const tasks = await db.pendingStorageCleanup.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const summary = {
    total: tasks.length,
    pending: tasks.filter(
      (t) => !t.resolvedAt && t.attempts < t.maxAttempts && !t.claimedAt
    ).length,
    inProgress: tasks.filter((t) => !t.resolvedAt && !!t.claimedAt).length,
    resolved: tasks.filter((t) => !!t.resolvedAt).length,
    exhausted: tasks.filter(
      (t) => !t.resolvedAt && t.attempts >= t.maxAttempts
    ).length,
  };

  return NextResponse.json({ summary, tasks });
}

export async function POST(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const authErr = requireRole(s, "ADMIN");
  if (authErr) return authErr;

  const result = await runPendingCleanups(db);
  return NextResponse.json(result);
}
