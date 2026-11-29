/**
 * GET /api/admin/mobile/devices
 * Lista todos los dispositivos móviles vinculados.
 * Solo ADMIN.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";

export async function GET(_request: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authErr = requireRole(session, "ADMIN");
  if (authErr) return authErr;

  const devices = await db.mobileDevice.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      createdAt: true,
      lastSeenAt: true,
      revokedAt: true,
      createdBy: { select: { name: true } },
    },
  });

  return NextResponse.json(devices);
}
