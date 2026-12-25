import { NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { pullFromStore } from "@/lib/store-sync";
import type { Session } from "next-auth";

/** POST /api/sync/pull — Importar productos de la tienda al Manager */
export async function POST() {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  try {
    const result = await pullFromStore();
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
