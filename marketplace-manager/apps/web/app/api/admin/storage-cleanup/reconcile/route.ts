/**
 * GET /api/admin/storage-cleanup/reconcile
 *
 * Informe de auditoría: compara archivos físicos en storage con
 * referencias en PostgreSQL y detecta huérfanos.
 *
 * Parámetros de query:
 *   safetyMinutes  Período de seguridad en minutos (default: 5).
 *                  Archivos más recientes no se marcan como "seguros para borrar".
 *
 * NUNCA elimina archivos — solo reporta.
 * Solo accesible para ADMIN autenticados.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { reconcileStorage } from "@/lib/storage-cleanup";

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const authErr = requireRole(s, "ADMIN");
  if (authErr) return authErr;

  const safetyMinutesParam = new URL(request.url).searchParams.get("safetyMinutes");
  const parsedMinutes = safetyMinutesParam ? parseInt(safetyMinutesParam, 10) : NaN;
  const safetyPeriodMs = !isNaN(parsedMinutes)
    ? Math.max(1, parsedMinutes) * 60_000
    : undefined; // usa el default del módulo (5 min)

  const reports = await reconcileStorage(db, { safetyPeriodMs });

  const totalOrphans = reports.reduce((sum, r) => sum + r.orphans.length, 0);
  const safeToDeleteCount = reports.reduce(
    (sum, r) => sum + r.orphans.filter((o) => o.safeToDelete).length,
    0
  );

  return NextResponse.json({
    summary: { totalOrphans, safeToDeleteCount },
    reports,
  });
}
