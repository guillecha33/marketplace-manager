/**
 * GET /api/ml-labels/print-jobs/pending — Jobs pendientes para el agente local.
 *
 * Auth: Bearer token del agente (no sesión NextAuth).
 * También libera jobs huérfanos (claimed hace > 5 min sin resultado).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createHash } from "node:crypto";

const CLAIM_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos

async function authenticateAgent(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const agent = await db.mlPrintAgent.findUnique({
    where: { tokenHash },
    select: { id: true, name: true, revokedAt: true },
  });

  if (!agent || agent.revokedAt) return null;
  return agent;
}

export async function GET(req: NextRequest) {
  const agent = await authenticateAgent(req);
  if (!agent) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  // Liberar jobs huérfanos
  const claimDeadline = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  await db.mlPrintJob.updateMany({
    where: {
      status: "claimed",
      claimedAt: { lt: claimDeadline },
    },
    data: {
      status: "pending",
      agentId: null,
      claimedAt: null,
    },
  });

  // Obtener jobs pendientes
  const jobs = await db.mlPrintJob.findMany({
    where: {
      status: "pending",
      OR: [
        { nextRetryAt: null },
        { nextRetryAt: { lte: new Date() } },
      ],
    },
    include: {
      label: {
        select: { id: true, mlShipmentId: true, originalKey: true, printKey: true },
      },
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
    take: 10,
  });

  const serialized = jobs.map((j) => ({
    id: j.id,
    labelId: j.labelId,
    priority: j.priority,
    printProfileId: j.printProfileId,
    label: j.label ? {
      id: j.label.id,
      mlShipmentId: j.label.mlShipmentId.toString(),
      hasOriginal: !!j.label.originalKey,
      hasPrint: !!j.label.printKey,
    } : null,
  }));

  if (jobs.length === 0) {
    return new NextResponse(null, { status: 204 });
  }

  return NextResponse.json({ jobs: serialized });
}
