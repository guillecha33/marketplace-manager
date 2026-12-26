/**
 * GET  /api/channel-commissions — listar comisiones por canal
 * PUT  /api/channel-commissions — actualizar comisión de un canal
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession, requireRole } from "@/lib/api-auth";
import type { Session } from "next-auth";

const updateSchema = z.object({
  platform: z.string().min(1),
  commissionPct: z.number().min(0).max(100).optional(),
  fixedFee: z.number().min(0).optional(),
  avgShippingCost: z.number().min(0).optional(),
  displayName: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const commissions = await db.channelCommission.findMany({
      where: { active: true },
      orderBy: { platform: "asc" },
    });
    return NextResponse.json(commissions);
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireRole(session as Session, "ADMIN");
  if (authError) return authError;

  try {
    const body = await request.json();
    const data = updateSchema.parse(body);

    const updated = await db.channelCommission.update({
      where: { platform: data.platform },
      data: {
        ...(data.commissionPct !== undefined && { commissionPct: data.commissionPct }),
        ...(data.fixedFee !== undefined && { fixedFee: data.fixedFee }),
        ...(data.avgShippingCost !== undefined && { avgShippingCost: data.avgShippingCost }),
        ...(data.displayName && { displayName: data.displayName }),
        ...(data.notes !== undefined && { notes: data.notes }),
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
