/**
 * GET /api/mobile/statuses
 * Devuelve los estados de producto válidos para la API móvil.
 * Los estados son la fuente de verdad del backend (lib/product-statuses.ts).
 * DRAFT se excluye — no es visible para dispositivos móviles.
 * Autenticación: Bearer token
 */
import { NextRequest, NextResponse } from "next/server";
import { MOBILE_PRODUCT_STATUSES } from "@/lib/product-statuses";
import { authenticateMobileDevice } from "@/lib/mobile-api-auth";

export async function GET(request: NextRequest) {
  const device = await authenticateMobileDevice(request.headers.get("authorization"));
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  return NextResponse.json({ statuses: [...MOBILE_PRODUCT_STATUSES] });
}
