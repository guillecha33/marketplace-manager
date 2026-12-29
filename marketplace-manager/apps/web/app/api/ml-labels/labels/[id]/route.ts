/**
 * GET /api/ml-labels/labels/[id] — Detalle de etiqueta.
 * GET /api/ml-labels/labels/[id]?download=original — Descargar PDF original.
 * GET /api/ml-labels/labels/[id]?download=print — Descargar PDF de impresión.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { getDriverForProvider } from "@/lib/storage";
import type { Session } from "next-auth";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const { id } = await context.params;
  const download = req.nextUrl.searchParams.get("download");

  const label = await db.mlLabel.findUnique({
    where: { id },
    include: {
      account: { select: { slot: true, name: true } },
      order: {
        select: {
          mlOrderId: true,
          buyerNickname: true,
          totalAmount: true,
          itemsSummary: true,
          shipmentStatus: true,
          trackingNumber: true,
        },
      },
    },
  });

  if (!label) {
    return NextResponse.json({ error: "Etiqueta no encontrada" }, { status: 404 });
  }

  // Descargar PDF
  if (download === "original" || download === "print") {
    const key = download === "original" ? label.originalKey : label.printKey;
    const provider = download === "original" ? label.originalProvider : label.printProvider;

    if (!key) {
      return NextResponse.json(
        { error: `PDF ${download} no disponible` },
        { status: 404 }
      );
    }

    try {
      const driver = getDriverForProvider(provider || null);
      const buffer = await driver.read(key);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="label-${label.mlShipmentId}-${download}.pdf"`,
          "Cache-Control": "private, max-age=3600",
        },
      });
    } catch {
      return NextResponse.json({ error: "Error al leer PDF" }, { status: 500 });
    }
  }

  // Detalle
  return NextResponse.json({
    ...label,
    mlShipmentId: label.mlShipmentId.toString(),
    order: label.order ? {
      ...label.order,
      mlOrderId: label.order.mlOrderId.toString(),
    } : null,
  });
}
