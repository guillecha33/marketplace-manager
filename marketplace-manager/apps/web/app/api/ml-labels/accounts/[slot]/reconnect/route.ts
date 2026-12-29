/**
 * POST /api/ml-labels/accounts/[slot]/reconnect — Re-iniciar OAuth.
 *
 * Redirige al flujo OAuth (mismo que /api/ml-labels/auth/[slot]).
 * Útil cuando el refresh token expiró o la cuenta tiene status=error.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { buildAuthUrl } from "@/lib/ml-labels/ml-api-client";
import { randomBytes } from "node:crypto";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ slot: string }> };

export async function POST(_req: NextRequest, context: RouteContext) {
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
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await db.mlOAuthState.create({
    data: { state, accountSlot: slot, expiresAt },
  });

  const authUrl = buildAuthUrl(state);
  return NextResponse.json({ authUrl, slot });
}
