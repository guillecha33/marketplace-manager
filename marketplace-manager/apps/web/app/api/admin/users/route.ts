/**
 * GET  /api/admin/users — Listar usuarios con filtros y paginación.
 * POST /api/admin/users — Crear nuevo usuario.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { hash } from "bcryptjs";
import { z } from "zod";
import type { Session } from "next-auth";

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const { searchParams } = req.nextUrl;
  const search = searchParams.get("search") || "";
  const role = searchParams.get("role") || "";
  const status = searchParams.get("status") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10)));

  const where: Record<string, unknown> = {};
  if (role) where.role = role;
  if (status) where.status = status;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
    ];
  }

  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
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
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.user.count({ where }),
  ]);

  // Stats
  const [totalUsers, activeCount, inactiveCount, blockedCount, adminCount] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { status: "active" } }),
    db.user.count({ where: { status: "inactive" } }),
    db.user.count({ where: { status: "blocked" } }),
    db.user.count({ where: { role: "ADMIN" } }),
  ]);

  return NextResponse.json({
    users,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    stats: { total: totalUsers, active: activeCount, inactive: inactiveCount, blocked: blockedCount, admins: adminCount },
  });
}

const CreateUserSchema = z.object({
  email: z.string().email("Correo inválido"),
  name: z.string().min(1, "Nombre requerido").max(100),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  role: z.enum(["ADMIN", "CATALOG_MANAGER"]),
  status: z.enum(["active", "inactive"]).default("active"),
});

export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body inválido" }, { status: 400 });

  const parsed = CreateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  // Verificar email único
  const existing = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    return NextResponse.json({ error: "Ya existe un usuario con ese correo" }, { status: 409 });
  }

  const passwordHash = await hash(parsed.data.password, 12);

  const user = await db.user.create({
    data: {
      email: parsed.data.email,
      name: parsed.data.name,
      passwordHash,
      role: parsed.data.role,
      status: parsed.data.status,
      mustChangePassword: true,
    },
    select: { id: true, email: true, name: true, role: true, status: true, createdAt: true },
  });

  // Auditoría
  const actor = (session as Session).user as { id: string };
  await db.userAuditLog.create({
    data: {
      actorId: actor.id,
      targetId: user.id,
      action: "created",
      details: JSON.stringify({ role: parsed.data.role, status: parsed.data.status }),
    },
  });

  return NextResponse.json(user, { status: 201 });
}
