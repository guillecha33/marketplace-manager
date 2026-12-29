/**
 * GET /api/ml-labels/orders — Lista órdenes ML con filtros.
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
  const shipmentStatus = searchParams.get("shipmentStatus") || undefined;
  const labelAvailable = searchParams.get("labelAvailable");
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10)));

  const where: Record<string, unknown> = {};
  if (accountId) where.accountId = accountId;
  if (status) where.status = status;
  if (shipmentStatus) where.shipmentStatus = shipmentStatus;
  if (labelAvailable === "true") where.labelAvailable = true;
  if (labelAvailable === "false") where.labelAvailable = false;

  const [orders, total] = await Promise.all([
    db.mlOrder.findMany({
      where,
      include: {
        account: { select: { slot: true, name: true, mlNickname: true } },
        labels: { select: { id: true, status: true } },
      },
      orderBy: { mlDateCreated: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.mlOrder.count({ where }),
  ]);

  // Serializar BigInt
  const serialized = orders.map((o) => ({
    ...o,
    mlOrderId: o.mlOrderId.toString(),
    mlPackId: o.mlPackId?.toString() || null,
    mlShipmentId: o.mlShipmentId?.toString() || null,
  }));

  return NextResponse.json({
    orders: serialized,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  });
}
