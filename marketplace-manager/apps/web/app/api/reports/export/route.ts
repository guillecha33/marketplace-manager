/**
 * GET /api/reports/export — Exportar pedidos como CSV.
 *
 * Query params:
 *   format = csv (único soportado por ahora)
 *   period = 7 | 30 | 90 | custom
 *   from   = ISO date string (requerido si period=custom)
 *   to     = ISO date string (requerido si period=custom)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

function resolveDateRange(params: URLSearchParams): { from: Date; to: Date } {
  const period = params.get("period") ?? "30";
  const now = new Date();

  if (period === "custom") {
    const fromStr = params.get("from");
    const toStr = params.get("to");
    if (!fromStr || !toStr) {
      throw new Error("Se requieren 'from' y 'to' para period=custom");
    }
    const from = new Date(fromStr);
    const to = new Date(toStr);
    to.setHours(23, 59, 59, 999);
    return { from, to };
  }

  const days = parseInt(period, 10) || 30;
  const from = new Date(now);
  from.setDate(from.getDate() - days);
  from.setHours(0, 0, 0, 0);
  return { from, to: now };
}

function escapeCsv(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatMXN(n: number): string {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  preparing: "Preparando",
  shipped: "Enviado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

const PAYMENT_LABELS: Record<string, string> = {
  unpaid: "Sin pagar",
  partial: "Parcial",
  paid: "Pagado",
};

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const { from, to } = resolveDateRange(searchParams);

    const orders = await db.order.findMany({
      where: { createdAt: { gte: from, lte: to } },
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { name: true } },
        items: { select: { title: true, quantity: true } },
      },
    });

    const BOM = "\uFEFF"; // Para que Excel reconozca UTF-8
    const header = "# Orden,Cliente,Productos,Subtotal,Descuento,Total,Pagado,Pendiente,Estado,Estado Pago,Fecha";
    const rows = orders.map((o) => {
      const products = o.items.map((i) => `${i.title} x${i.quantity}`).join("; ");
      const pending = Math.max(0, o.total - o.amountPaid);
      const date = o.createdAt.toISOString().slice(0, 10);

      return [
        escapeCsv(o.orderNumber),
        escapeCsv(o.customer?.name ?? "Sin cliente"),
        escapeCsv(products),
        formatMXN(o.subtotal),
        formatMXN(o.discount),
        formatMXN(o.total),
        formatMXN(o.amountPaid),
        formatMXN(pending),
        STATUS_LABELS[o.status] ?? o.status,
        PAYMENT_LABELS[o.paymentStatus] ?? o.paymentStatus,
        date,
      ].join(",");
    });

    const csv = BOM + header + "\n" + rows.join("\n");

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="reporte-ventas-${from.toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("Error en /api/reports/export:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
