/**
 * GET /api/ml-labels/print-jobs/[id]/document — Descargar PDF del job.
 *
 * Auth: Bearer token del agente local.
 * Sirve el PDF preparado (o el original si no hay preparado).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getDriverForProvider } from "@/lib/storage";
import { createHash } from "node:crypto";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const token = authHeader.slice(7);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const agent = await db.mlPrintAgent.findUnique({
    where: { tokenHash },
    select: { id: true, revokedAt: true },
  });

  if (!agent || agent.revokedAt) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { id } = await context.params;

  const job = await db.mlPrintJob.findUnique({
    where: { id },
    include: {
      label: {
        select: {
          originalKey: true,
          originalProvider: true,
          printKey: true,
          printProvider: true,
          mlShipmentId: true,
        },
      },
    },
  });

  if (!job || !job.label) {
    return NextResponse.json({ error: "Job no encontrado" }, { status: 404 });
  }

  // Preferir PDF preparado, fallback al original
  const key = job.label.printKey || job.label.originalKey;
  const provider = job.label.printKey ? job.label.printProvider : job.label.originalProvider;

  if (!key) {
    return NextResponse.json({ error: "PDF no disponible" }, { status: 404 });
  }

  try {
    const driver = getDriverForProvider(provider || null);
    const buffer = await driver.read(key);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="label-${job.label.mlShipmentId}.pdf"`,
        "Content-Length": buffer.length.toString(),
      },
    });
  } catch {
    return NextResponse.json({ error: "Error al leer PDF" }, { status: 500 });
  }
}
