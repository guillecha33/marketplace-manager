/**
 * POST /api/ml-labels/accounts/[slot]/disconnect — Desconectar cuenta ML.
 *
 * Limpia tokens pero conserva historial (órdenes, etiquetas, impresiones).
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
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

  const account = await db.mercadoLibreAccount.findUnique({ where: { slot } });
  if (!account) {
    return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 });
  }

  await db.mercadoLibreAccount.update({
    where: { slot },
    data: {
      accessTokenEnc: null,
      refreshTokenEnc: null,
      tokenExpiresAt: null,
      tokenScope: null,
      refreshLock: null,
      status: "disconnected",
      disconnectedAt: new Date(),
      lastError: null,
      lastErrorAt: null,
    },
  });

  return NextResponse.json({ ok: true, slot });
}
