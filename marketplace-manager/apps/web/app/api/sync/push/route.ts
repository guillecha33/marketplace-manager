import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { pushToStore, pushAllUnsynced } from "@/lib/store-sync";
import type { Session } from "next-auth";
import { z } from "zod";

const PushBodySchema = z.object({
  productId: z.string().min(1).optional(),
  all: z.boolean().optional(),
});

/** POST /api/sync/push — Exportar producto(s) del Manager a la tienda */
export async function POST(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON inválido" }, { status: 400 });
  }

  const parsed = PushBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parámetros inválidos", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    if (parsed.data.all) {
      const result = await pushAllUnsynced();
      return NextResponse.json(result);
    }

    if (!parsed.data.productId) {
      return NextResponse.json(
        { error: "Se requiere productId o all:true" },
        { status: 400 }
      );
    }

    const result = await pushToStore(parsed.data.productId);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
