/**
 * GET /api/ml-labels/print-jobs — Lista de trabajos de impresión con filtros.
 * POST /api/ml-labels/print-jobs — Crear trabajo de impresión manual.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";
import type { Session } from "next-auth";

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const { searchParams } = req.nextUrl;
  const accountId = searchParams.get("accountId") || undefined;
  const status = searchParams.get("status") || undefined;
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10)));

  const where: Record<string, unknown> = {};
  if (accountId) where.accountId = accountId;
  if (status) where.status = status;

  const [jobs, total] = await Promise.all([
    db.mlPrintJob.findMany({
      where,
      include: {
        account: { select: { slot: true, name: true } },
        label: {
          select: {
            mlShipmentId: true,
            format: true,
            order: {
              select: { mlOrderId: true, buyerNickname: true, itemsSummary: true },
            },
          },
        },
        agent: { select: { name: true, status: true } },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.mlPrintJob.count({ where }),
  ]);

  const serialized = jobs.map((j) => ({
    ...j,
    label: j.label ? {
      ...j.label,
      mlShipmentId: j.label.mlShipmentId.toString(),
      order: j.label.order ? {
        ...j.label.order,
        mlOrderId: j.label.order.mlOrderId.toString(),
      } : null,
    } : null,
  }));

  return NextResponse.json({ jobs: serialized, total, page, limit, totalPages: Math.ceil(total / limit) });
}

const createJobSchema = z.object({
  labelId: z.string().min(1),
  priority: z.number().int().optional(),
});

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body requerido" }, { status: 400 });

  const parsed = createJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const label = await db.mlLabel.findUnique({
    where: { id: parsed.data.labelId },
    select: { id: true, accountId: true },
  });
  if (!label) {
    return NextResponse.json({ error: "Etiqueta no encontrada" }, { status: 404 });
  }

  const job = await db.mlPrintJob.create({
    data: {
      accountId: label.accountId,
      labelId: label.id,
      priority: parsed.data.priority ?? 0,
      status: "pending",
    },
  });

  await db.mlPrintEvent.create({
    data: {
      jobId: job.id,
      event: "created",
      details: "Trabajo creado manualmente",
      userId: (session as Session).user?.id || null,
    },
  });

  return NextResponse.json(job, { status: 201 });
}
