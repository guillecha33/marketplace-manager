/**
 * PATCH  /api/admin/mobile/devices/[id]  — revocar o restaurar dispositivo
 * DELETE /api/admin/mobile/devices/[id]  — eliminar dispositivo permanentemente
 * Solo ADMIN.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";

// PATCH — revocar o restaurar dispositivo
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authErr = requireRole(session, "ADMIN");
  if (authErr) return authErr;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const revoke = body.revoke === true;

  try {
    const device = await db.mobileDevice.update({
      where: { id },
      data: { revokedAt: revoke ? new Date() : null },
      select: { id: true, name: true, revokedAt: true },
    });
    return NextResponse.json(device);
  } catch {
    return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
  }
}

// DELETE — eliminar dispositivo permanentemente
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authErr = requireRole(session, "ADMIN");
  if (authErr) return authErr;

  const { id } = await params;
  const result = await db.mobileDevice.deleteMany({ where: { id } });
  if (result.count === 0) {
    return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true });
}
