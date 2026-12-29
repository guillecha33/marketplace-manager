/**
 * PUT /api/ml-labels/accounts/[slot] — Actualizar nombre de una cuenta ML.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ slot: string }> };

const updateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  autoDownload: z.boolean().optional(),
  autoPrint: z.boolean().optional(),
});

export async function PUT(req: NextRequest, context: RouteContext) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const { slot: slotStr } = await context.params;
  const slot = parseInt(slotStr, 10);
  if (isNaN(slot) || slot < 1 || slot > 4) {
    return NextResponse.json({ error: "Slot debe ser 1-4" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body requerido" }, { status: 400 });

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  // Upsert por slot (puede no existir aún en BD)
  const account = await db.mercadoLibreAccount.upsert({
    where: { slot },
    create: {
      slot,
      name: parsed.data.name || `ML ${slot}`,
      browserRef: ["Opera", "Firefox", "Brave", "Chrome"][slot - 1] || "",
    },
    update: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.autoDownload !== undefined ? { autoDownload: parsed.data.autoDownload } : {}),
      ...(parsed.data.autoPrint !== undefined ? { autoPrint: parsed.data.autoPrint } : {}),
    },
    select: { id: true, slot: true, name: true, autoDownload: true, autoPrint: true },
  });

  return NextResponse.json(account);
}
