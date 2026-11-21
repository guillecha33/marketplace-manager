import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { processSyncQueue } from "@/lib/disfraces-mary-sync";

/** GET /api/sync/status — estado de la cola */
export async function GET() {
  const [pending, failed, done] = await Promise.all([
    db.syncQueue.count({ where: { status: "PENDING" } }),
    db.syncQueue.count({ where: { status: "FAILED" } }),
    db.syncQueue.count({ where: { status: "DONE" } }),
  ]);

  const recent = await db.syncQueue.findMany({
    where: { status: { in: ["PENDING", "FAILED"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, productId: true, operation: true, status: true, attempts: true, lastError: true, createdAt: true },
  });

  return NextResponse.json({ pending, failed, done, recent });
}

/** POST /api/sync/status — procesar cola manualmente */
export async function POST() {
  const result = await processSyncQueue();
  return NextResponse.json(result);
}
