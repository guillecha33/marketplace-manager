/**
 * GET /api/mobile/statuses
 * Devuelve los estados de producto válidos para la API móvil.
 * Los estados son la fuente de verdad del backend (lib/product-statuses.ts).
 * DRAFT se excluye — no es visible para dispositivos móviles.
 * Autenticación: Bearer token
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { extractBearerToken, hashToken } from "@/lib/mobile-auth";
import { MOBILE_PRODUCT_STATUSES } from "@/lib/product-statuses";

async function authenticateMobile(request: NextRequest) {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token) return null;
  const tokenHash = hashToken(token);
  return db.mobileDevice.findFirst({
    where: { tokenHash, revokedAt: null },
    select: { id: true },
  });
}

export async function GET(request: NextRequest) {
  const device = await authenticateMobile(request);
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  return NextResponse.json({ statuses: [...MOBILE_PRODUCT_STATUSES] });
}
