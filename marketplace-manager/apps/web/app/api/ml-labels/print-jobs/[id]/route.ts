/**
 * PATCH /api/ml-labels/print-jobs/[id] — Actualizar estado de un job.
 *
 * Usado por el agente local para: claim, downloading, processing, spooled, printed, error.
 * Usado por ADMIN para: cancelled.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  status: z.enum(["claimed", "downloading", "processing", "spooled", "printed", "error", "cancelled"]),
  agentId: z.string().optional(),
  spoolerJobId: z.string().optional(),
  errorMessage: z.string().optional(),
  errorCode: z.string().optional(),
  printerName: z.string().optional(),
});

async function getAgentFromToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return db.mlPrintAgent.findUnique({
    where: { tokenHash },
    select: { id: true, revokedAt: true },
  });
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  // Auth: agente token O sesión ADMIN
  let agentId: string | null = null;
  let userId: string | null = null;

  const agent = await getAgentFromToken(req);
  if (agent && !agent.revokedAt) {
    agentId = agent.id;
  } else {
    const session = await requireSession();
    if (session instanceof Response) return session;
    const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
    if (authError) return authError;
    userId = (session as Session).user?.id || null;
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body requerido" }, { status: 400 });

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const job = await db.mlPrintJob.findUnique({ where: { id } });
  if (!job) {
    return NextResponse.json({ error: "Job no encontrado" }, { status: 404 });
  }

  // Claim atómico — usa updateMany con condición para prevenir race conditions
  if (parsed.data.status === "claimed") {
    const claimed = await db.mlPrintJob.updateMany({
      where: { id, status: "pending" },
      data: { status: "claimed", agentId, claimedAt: new Date() },
    });
    if (claimed.count === 0) {
      return NextResponse.json({ error: "Job ya reclamado o procesado" }, { status: 409 });
    }
    await db.mlPrintEvent.create({
      data: { jobId: id, event: "claimed", details: "", agentId, userId },
    });
    const updated = await db.mlPrintJob.findUnique({ where: { id } });
    return NextResponse.json(updated);
  }

  // Guard: no permitir marcar como printed si ya está printed
  if (parsed.data.status === "printed" && job.status === "printed") {
    return NextResponse.json({ error: "Job ya impreso" }, { status: 409 });
  }

  const updateData: Record<string, unknown> = {
    status: parsed.data.status,
  };
  if (parsed.data.status === "printed") {
    updateData.printedAt = new Date();
  }
  if (parsed.data.status === "error") {
    updateData.errorMessage = parsed.data.errorMessage || null;
    updateData.errorCode = parsed.data.errorCode || null;
    updateData.attempts = { increment: 1 };
    // Si quedan reintentos, volver a pending
    if (job.attempts + 1 < job.maxAttempts) {
      updateData.status = "pending";
      updateData.agentId = null;
      updateData.claimedAt = null;
      updateData.nextRetryAt = new Date(Date.now() + 30000 * Math.pow(2, job.attempts));
    }
  }
  if (parsed.data.spoolerJobId) updateData.spoolerJobId = parsed.data.spoolerJobId;
  if (parsed.data.printerName) updateData.printerName = parsed.data.printerName;

  const updated = await db.mlPrintJob.update({ where: { id }, data: updateData });

  // Registrar evento
  await db.mlPrintEvent.create({
    data: {
      jobId: id,
      event: parsed.data.status,
      details: parsed.data.errorMessage || "",
      agentId,
      userId,
    },
  });

  return NextResponse.json(updated);
}
