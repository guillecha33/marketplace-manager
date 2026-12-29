/**
 * POST /api/ml-labels/print-jobs/[id]/reprint — Solicitar reimpresión manual.
 *
 * Crea un nuevo job con isReprint=true referenciando al original.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const { id } = await context.params;

  const originalJob = await db.mlPrintJob.findUnique({
    where: { id },
    select: { id: true, accountId: true, labelId: true, printProfileId: true },
  });

  if (!originalJob) {
    return NextResponse.json({ error: "Job no encontrado" }, { status: 404 });
  }

  const userId = (session as Session).user?.id || null;

  const reprintJob = await db.mlPrintJob.create({
    data: {
      accountId: originalJob.accountId,
      labelId: originalJob.labelId,
      printProfileId: originalJob.printProfileId,
      status: "pending",
      isReprint: true,
      reprintRequestedBy: userId,
      originalJobId: originalJob.id,
    },
  });

  await db.mlPrintEvent.create({
    data: {
      jobId: reprintJob.id,
      event: "reprinted",
      details: `Reimpresión del job ${originalJob.id}`,
      userId,
    },
  });

  return NextResponse.json(reprintJob, { status: 201 });
}
