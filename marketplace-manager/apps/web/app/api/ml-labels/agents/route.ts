/**
 * GET /api/ml-labels/agents — Lista agentes registrados.
 * POST /api/ml-labels/agents — Registrar nuevo agente (genera token).
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import type { Session } from "next-auth";

export async function GET() {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const agents = await db.mlPrintAgent.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      lastHeartbeatAt: true,
      lastError: true,
      version: true,
      printerName: true,
      printerStatus: true,
      pollingIntervalMs: true,
      revokedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json(agents);
}

const createSchema = z.object({
  name: z.string().min(1).max(100).optional(),
});

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const body = await req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);

  // Generar token (se muestra UNA vez al admin, luego solo el hash en BD)
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const agent = await db.mlPrintAgent.create({
    data: {
      name: parsed.success ? (parsed.data.name || "Agente Local") : "Agente Local",
      tokenHash,
    },
  });

  // El token en texto plano se retorna UNA SOLA VEZ
  return NextResponse.json(
    {
      id: agent.id,
      name: agent.name,
      token, // Solo visible en esta respuesta
      message:
        "Guarda este token. No podrás verlo de nuevo. Configúralo en el agente local.",
    },
    { status: 201 }
  );
}
