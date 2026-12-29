/**
 * GET /api/ml-labels/auth/[slot] — Iniciar OAuth para una cuenta ML.
 *
 * Genera state CSRF, lo persiste en BD, y redirige al usuario a ML.
 * Slot: 1-4
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { buildAuthUrl } from "@/lib/ml-labels/ml-api-client";
import { randomBytes } from "node:crypto";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ slot: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const { slot: slotStr } = await context.params;
  const slot = parseInt(slotStr, 10);
  if (isNaN(slot) || slot < 1 || slot > 4) {
    return NextResponse.json({ error: "Slot debe ser 1-4" }, { status: 400 });
  }

  // Generar state CSRF
  const state = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutos

  // Persistir state
  await db.mlOAuthState.create({
    data: { state, accountSlot: slot, expiresAt },
  });

  // Asegurar que exista la cuenta (upsert por slot)
  const SLOT_NAMES: Record<number, { name: string; browserRef: string }> = {
    1: { name: "ML 1 (Opera)", browserRef: "Opera" },
    2: { name: "ML 2 (Firefox)", browserRef: "Firefox" },
    3: { name: "ML 3 (Brave)", browserRef: "Brave" },
    4: { name: "ML 4 (Chrome)", browserRef: "Chrome" },
  };
  const defaults = SLOT_NAMES[slot] || { name: `ML ${slot}`, browserRef: "" };

  await db.mercadoLibreAccount.upsert({
    where: { slot },
    create: { slot, name: defaults.name, browserRef: defaults.browserRef },
    update: {}, // No sobreescribir si ya existe
  });

  // Redirigir a ML
  const authUrl = buildAuthUrl(state);
  return NextResponse.redirect(authUrl);
}
