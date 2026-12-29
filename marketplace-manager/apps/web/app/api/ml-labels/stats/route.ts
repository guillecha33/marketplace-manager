/**
 * GET /api/ml-labels/stats — Resumen del módulo ML Labels.
 */
import { NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import type { Session } from "next-auth";

export async function GET() {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const [
    accountsConnected,
    ordersToday,
    labelsTotal,
    labelsDownloaded,
    jobsPending,
    jobsPrinted,
    jobsError,
    agentOnline,
  ] = await Promise.all([
    db.mercadoLibreAccount.count({ where: { status: "connected" } }),
    db.mlOrder.count({
      where: {
        mlDateCreated: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
      },
    }),
    db.mlLabel.count(),
    db.mlLabel.count({ where: { status: "downloaded" } }),
    db.mlPrintJob.count({ where: { status: "pending" } }),
    db.mlPrintJob.count({ where: { status: "printed" } }),
    db.mlPrintJob.count({ where: { status: "error" } }),
    db.mlPrintAgent.count({
      where: {
        status: "online",
        revokedAt: null,
        lastHeartbeatAt: { gte: new Date(Date.now() - 2 * 60 * 1000) },
      },
    }),
  ]);

  return NextResponse.json({
    accountsConnected,
    ordersToday,
    labels: { total: labelsTotal, downloaded: labelsDownloaded },
    printJobs: { pending: jobsPending, printed: jobsPrinted, error: jobsError },
    agentOnline: agentOnline > 0,
  });
}
