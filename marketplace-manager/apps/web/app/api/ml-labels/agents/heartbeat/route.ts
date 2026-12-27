/**
 * POST /api/ml-labels/agents/heartbeat — Heartbeat del agente local.
 *
 * Auth: Bearer token del agente.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createHash } from "node:crypto";
import { z } from "zod";

const heartbeatSchema = z.object({
  status: z.enum(["online", "offline", "error"]).optional(),
  printerName: z.string().optional(),
  printerStatus: z.string().optional(),
  version: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const token = authHeader.slice(7);
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const agent = await db.mlPrintAgent.findUnique({
    where: { tokenHash },
    select: { id: true, revokedAt: true, pollingIntervalMs: true },
  });

  if (!agent || agent.revokedAt) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = heartbeatSchema.safeParse(body);
  const data = parsed.success ? parsed.data : {};

  await db.mlPrintAgent.update({
    where: { id: agent.id },
    data: {
      status: data.status || "online",
      lastHeartbeatAt: new Date(),
      printerName: data.printerName ?? undefined,
      printerStatus: data.printerStatus ?? undefined,
      version: data.version ?? undefined,
    },
  });

  return NextResponse.json({
    ok: true,
    pollingIntervalMs: agent.pollingIntervalMs,
  });
}
