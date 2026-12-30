/**
 * GET    /api/admin/users/[id] — Detalle de usuario con historial de auditoría.
 * PATCH  /api/admin/users/[id] — Editar usuario (nombre, email, rol, status).
 * DELETE /api/admin/users/[id] — Desactivar usuario (soft).
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { hash, compare } from "bcryptjs";
import { randomBytes, createHash } from "crypto";
import { z } from "zod";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const { id } = await context.params;

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      lastLoginAt: true,
      mustChangePassword: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
  }

  // Historial de auditoría
  const auditLogs = await db.userAuditLog.findMany({
    where: { targetId: id },
    include: { actor: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({ user, auditLogs });
}

const UpdateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  email: z.string().email().optional(),
  role: z.enum(["ADMIN", "CATALOG_MANAGER"]).optional(),
  status: z.enum(["active", "inactive", "blocked"]).optional(),
  // Password management
  action: z.enum(["reset_password", "revoke_sessions", "change_password"]).optional(),
  newPassword: z.string().min(8).optional(),
  currentPassword: z.string().optional(),
});

export async function PATCH(req: NextRequest, context: RouteContext) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const sess = session as Session;
  const actor = sess.user as { id: string; role?: string };

  const { id } = await context.params;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body inválido" }, { status: 400 });

  const parsed = UpdateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const user = await db.user.findUnique({ where: { id } });
  if (!user) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

  // Cambio de contraseña propia (cualquier usuario autenticado)
  if (parsed.data.action === "change_password") {
    if (actor.id !== id) {
      // Solo ADMIN puede cambiar contraseña de otros
      const roleErr = requireRole(sess, "ADMIN");
      if (roleErr) return roleErr;
    } else {
      // Cambio propio: requiere contraseña actual
      if (!parsed.data.currentPassword) {
        return NextResponse.json({ error: "Contraseña actual requerida" }, { status: 400 });
      }
      const valid = await compare(parsed.data.currentPassword, user.passwordHash);
      if (!valid) {
        return NextResponse.json({ error: "Contraseña actual incorrecta" }, { status: 403 });
      }
    }
    if (!parsed.data.newPassword) {
      return NextResponse.json({ error: "Nueva contraseña requerida" }, { status: 400 });
    }
    const newHash = await hash(parsed.data.newPassword, 12);
    await db.user.update({
      where: { id },
      data: { passwordHash: newHash, mustChangePassword: false, sessionInvalidatedAt: new Date() },
    });
    await db.userAuditLog.create({
      data: { actorId: actor.id, targetId: id, action: "password_changed", details: "" },
    });
    return NextResponse.json({ ok: true, message: "Contraseña actualizada" });
  }

  // Operaciones de ADMIN solamente
  const roleErr = requireRole(sess, "ADMIN");
  if (roleErr) return roleErr;

  // Reset de contraseña (genera temporal)
  if (parsed.data.action === "reset_password") {
    const tempPassword = randomBytes(12).toString("base64url");
    const newHash = await hash(tempPassword, 12);
    await db.user.update({
      where: { id },
      data: { passwordHash: newHash, mustChangePassword: true, sessionInvalidatedAt: new Date() },
    });
    await db.userAuditLog.create({
      data: { actorId: actor.id, targetId: id, action: "password_reset", details: "" },
    });
    // Contraseña temporal se muestra UNA VEZ al admin
    return NextResponse.json({ ok: true, temporaryPassword: tempPassword, message: "Contraseña restablecida" });
  }

  // Revocar sesiones
  if (parsed.data.action === "revoke_sessions") {
    await db.user.update({
      where: { id },
      data: { sessionInvalidatedAt: new Date() },
    });
    await db.userAuditLog.create({
      data: { actorId: actor.id, targetId: id, action: "sessions_revoked", details: "" },
    });
    return NextResponse.json({ ok: true, message: "Sesiones revocadas" });
  }

  // Protección: no desactivar/bloquear al último admin activo
  if (parsed.data.status && parsed.data.status !== "active" && user.role === "ADMIN") {
    const activeAdmins = await db.user.count({ where: { role: "ADMIN", status: "active" } });
    if (activeAdmins <= 1) {
      return NextResponse.json({ error: "No se puede desactivar al último administrador activo" }, { status: 400 });
    }
  }

  // Protección: no cambiar rol del último admin
  if (parsed.data.role && parsed.data.role !== "ADMIN" && user.role === "ADMIN") {
    const activeAdmins = await db.user.count({ where: { role: "ADMIN", status: "active" } });
    if (activeAdmins <= 1) {
      return NextResponse.json({ error: "No se puede cambiar el rol del último administrador" }, { status: 400 });
    }
  }

  // Verificar email único si se cambia
  if (parsed.data.email && parsed.data.email !== user.email) {
    const existing = await db.user.findUnique({ where: { email: parsed.data.email } });
    if (existing) {
      return NextResponse.json({ error: "Ya existe un usuario con ese correo" }, { status: 409 });
    }
  }

  // Construir cambios
  const changes: Record<string, unknown> = {};
  const auditDetails: Record<string, { from: unknown; to: unknown }> = {};

  if (parsed.data.name && parsed.data.name !== user.name) {
    changes.name = parsed.data.name;
    auditDetails.name = { from: user.name, to: parsed.data.name };
  }
  if (parsed.data.email && parsed.data.email !== user.email) {
    changes.email = parsed.data.email;
    auditDetails.email = { from: user.email, to: parsed.data.email };
  }
  if (parsed.data.role && parsed.data.role !== user.role) {
    changes.role = parsed.data.role;
    auditDetails.role = { from: user.role, to: parsed.data.role };
  }
  if (parsed.data.status && parsed.data.status !== user.status) {
    changes.status = parsed.data.status;
    auditDetails.status = { from: user.status, to: parsed.data.status };
    // Si se bloquea, invalidar sesiones
    if (parsed.data.status === "blocked" || parsed.data.status === "inactive") {
      changes.sessionInvalidatedAt = new Date();
    }
  }

  if (Object.keys(changes).length === 0) {
    return NextResponse.json({ ok: true, message: "Sin cambios" });
  }

  const updated = await db.user.update({
    where: { id },
    data: changes,
    select: { id: true, email: true, name: true, role: true, status: true, lastLoginAt: true, createdAt: true, updatedAt: true },
  });

  // Determinar acción de auditoría
  let action = "updated";
  if (auditDetails.status) {
    const newStatus = parsed.data.status;
    if (newStatus === "active" && user.status === "inactive") action = "activated";
    else if (newStatus === "active" && user.status === "blocked") action = "unblocked";
    else if (newStatus === "inactive") action = "deactivated";
    else if (newStatus === "blocked") action = "blocked";
  }
  if (auditDetails.role) action = "role_changed";

  await db.userAuditLog.create({
    data: {
      actorId: actor.id,
      targetId: id,
      action,
      details: JSON.stringify(auditDetails),
    },
  });

  return NextResponse.json(updated);
}
