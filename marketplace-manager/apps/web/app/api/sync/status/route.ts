import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { processSyncQueue } from "@/lib/disfraces-mary-sync";
import { getSyncStatus } from "@/lib/store-sync";
import { requireSession, requireRole } from "@/lib/api-auth";
import type { Session } from "next-auth";

/** GET /api/sync/status — estado de la cola + stats de sincronización bidireccional */
export async function GET() {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const [pending, failed, done, syncStatus] = await Promise.all([
    db.syncQueue.count({ where: { status: "PENDING" } }),
    db.syncQueue.count({ where: { status: "FAILED" } }),
    db.syncQueue.count({ where: { status: "DONE" } }),
    getSyncStatus(),
  ]);

  const recent = await db.syncQueue.findMany({
    where: { status: { in: ["PENDING", "FAILED"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true, productId: true, operation: true,
      status: true, attempts: true, lastError: true, createdAt: true,
    },
  });

  return NextResponse.json({ pending, failed, done, recent, sync: syncStatus });
}

/** POST /api/sync/status — procesar cola manualmente (requiere sesión de admin) */
export async function POST() {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const result = await processSyncQueue();
  return NextResponse.json(result);
}
