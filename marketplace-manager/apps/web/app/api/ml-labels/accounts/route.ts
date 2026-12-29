/**
 * GET /api/ml-labels/accounts — Lista las 4 cuentas ML con estado.
 *
 * Nunca expone tokens. Solo metadata y estado.
 */
import { NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import type { Session } from "next-auth";

export async function GET() {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const accounts = await db.mercadoLibreAccount.findMany({
    orderBy: { slot: "asc" },
    select: {
      id: true,
      slot: true,
      name: true,
      browserRef: true,
      mlUserId: true,
      mlNickname: true,
      mlSiteId: true,
      status: true,
      lastError: true,
      lastErrorAt: true,
      lastSyncAt: true,
      tokenExpiresAt: true,
      autoDownload: true,
      autoPrint: true,
      createdAt: true,
      disconnectedAt: true,
    },
  });

  // Asegurar slots 1-4 siempre presentes
  const DEFAULTS: Record<number, { name: string; browserRef: string }> = {
    1: { name: "ML 1 (Opera)", browserRef: "Opera" },
    2: { name: "ML 2 (Firefox)", browserRef: "Firefox" },
    3: { name: "ML 3 (Brave)", browserRef: "Brave" },
    4: { name: "ML 4 (Chrome)", browserRef: "Chrome" },
  };

  const existingSlots = new Set(accounts.map((a) => a.slot));
  const result = [...accounts];

  for (let slot = 1; slot <= 4; slot++) {
    if (!existingSlots.has(slot)) {
      result.push({
        id: "",
        slot,
        name: DEFAULTS[slot].name,
        browserRef: DEFAULTS[slot].browserRef,
        mlUserId: null,
        mlNickname: null,
        mlSiteId: "MLM",
        status: "disconnected",
        lastError: null,
        lastErrorAt: null,
        lastSyncAt: null,
        tokenExpiresAt: null,
        autoDownload: true,
        autoPrint: false,
        createdAt: new Date(),
        disconnectedAt: null,
      });
    }
  }

  result.sort((a, b) => a.slot - b.slot);

  // Serializar BigInt
  const serialized = result.map((a) => ({
    ...a,
    mlUserId: a.mlUserId ? a.mlUserId.toString() : null,
  }));

  return NextResponse.json(serialized);
}
