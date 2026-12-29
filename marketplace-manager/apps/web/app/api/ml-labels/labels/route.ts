/**
 * GET /api/ml-labels/labels — Lista etiquetas con filtros.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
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

  const [labels, total] = await Promise.all([
    db.mlLabel.findMany({
      where,
      include: {
        account: { select: { slot: true, name: true } },
        order: { select: { mlOrderId: true, buyerNickname: true, totalAmount: true, itemsSummary: true } },
      },
      orderBy: { downloadedAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.mlLabel.count({ where }),
  ]);

  const serialized = labels.map((l) => ({
    ...l,
    mlShipmentId: l.mlShipmentId.toString(),
    order: l.order ? {
      ...l.order,
      mlOrderId: l.order.mlOrderId.toString(),
    } : null,
  }));

  return NextResponse.json({
    labels: serialized,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  });
}
