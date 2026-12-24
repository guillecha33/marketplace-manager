/**
 * GET /api/reports — Datos agregados para el dashboard de reportes.
 *
 * Query params:
 *   period = 7 | 30 | 90 | custom
 *   from   = ISO date string (requerido si period=custom)
 *   to     = ISO date string (requerido si period=custom)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

// ── Helpers ──────────────────────────────────────────────────────────────────

function resolveDateRange(params: URLSearchParams): { from: Date; to: Date } {
  const period = params.get("period") ?? "30";
  const now = new Date();

  if (period === "custom") {
    const fromStr = params.get("from");
    const toStr = params.get("to");
    if (!fromStr || !toStr) {
      throw new Error("Se requieren los parámetros 'from' y 'to' para period=custom");
    }
    const from = new Date(fromStr);
    const to = new Date(toStr);
    // Asegurar que 'to' cubra el día completo
    to.setHours(23, 59, 59, 999);
    return { from, to };
  }

  const days = parseInt(period, 10) || 30;
  const from = new Date(now);
  from.setDate(from.getDate() - days);
  from.setHours(0, 0, 0, 0);
  return { from, to: now };
}

function previousPeriod(from: Date, to: Date): { from: Date; to: Date } {
  const diff = to.getTime() - from.getTime();
  return {
    from: new Date(from.getTime() - diff),
    to: new Date(from.getTime() - 1),
  };
}

function pct(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

// ── Handler ──────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const { from, to } = resolveDateRange(searchParams);
    const dateFilter = { createdAt: { gte: from, lte: to } };

    // ── Summary ────────────────────────────────────────────────────────────
    const allOrders = await db.order.findMany({
      where: dateFilter,
      select: {
        status: true,
        paymentStatus: true,
        total: true,
        amountPaid: true,
        createdAt: true,
      },
    });

    let totalRevenue = 0;
    let pendingRevenue = 0;
    let cancelledRevenue = 0;
    let deliveredOrders = 0;
    const statusBreakdown: Record<string, number> = {};
    const paymentBreakdown = { paid: 0, partial: 0, unpaid: 0 };

    for (const o of allOrders) {
      // Status breakdown
      statusBreakdown[o.status] = (statusBreakdown[o.status] ?? 0) + 1;

      if (o.status === "cancelled") {
        cancelledRevenue += o.total;
        continue;
      }

      // Revenue from delivered orders (actual money received)
      if (o.status === "delivered") {
        totalRevenue += o.amountPaid;
        deliveredOrders++;
      }

      // Pending = what's left to collect from non-cancelled orders
      pendingRevenue += o.total - o.amountPaid;

      // Payment breakdown (non-cancelled)
      if (o.paymentStatus === "paid") paymentBreakdown.paid += o.amountPaid;
      else if (o.paymentStatus === "partial") paymentBreakdown.partial += o.amountPaid;
      else paymentBreakdown.unpaid += o.total;
    }

    const totalOrders = allOrders.length;
    const avgOrderValue = deliveredOrders > 0 ? totalRevenue / deliveredOrders : 0;

    // ── Revenue by day ─────────────────────────────────────────────────────
    const deliveredInPeriod = await db.order.findMany({
      where: {
        ...dateFilter,
        status: "delivered",
      },
      select: { createdAt: true, amountPaid: true },
    });

    const revenueMap = new Map<string, { revenue: number; orders: number }>();
    for (const o of deliveredInPeriod) {
      const day = o.createdAt.toISOString().slice(0, 10);
      const existing = revenueMap.get(day) ?? { revenue: 0, orders: 0 };
      existing.revenue += o.amountPaid;
      existing.orders += 1;
      revenueMap.set(day, existing);
    }

    // Fill all days in range
    const revenueByDay: { date: string; revenue: number; orders: number }[] = [];
    const cursor = new Date(from);
    while (cursor <= to) {
      const day = cursor.toISOString().slice(0, 10);
      const data = revenueMap.get(day) ?? { revenue: 0, orders: 0 };
      revenueByDay.push({ date: day, ...data });
      cursor.setDate(cursor.getDate() + 1);
    }

    // ── Top products ───────────────────────────────────────────────────────
    const deliveredOrderIds = (
      await db.order.findMany({
        where: { ...dateFilter, status: "delivered" },
        select: { id: true },
      })
    ).map((o) => o.id);

    let topProducts: { title: string; productId: string | null; quantity: number; revenue: number }[] = [];
    if (deliveredOrderIds.length > 0) {
      const items = await db.orderItem.findMany({
        where: { orderId: { in: deliveredOrderIds } },
        select: { title: true, productId: true, quantity: true, subtotal: true },
      });

      const productMap = new Map<string, { title: string; productId: string | null; quantity: number; revenue: number }>();
      for (const item of items) {
        const key = item.productId ?? item.title;
        const existing = productMap.get(key) ?? {
          title: item.title,
          productId: item.productId,
          quantity: 0,
          revenue: 0,
        };
        existing.quantity += item.quantity;
        existing.revenue += item.subtotal;
        productMap.set(key, existing);
      }

      topProducts = Array.from(productMap.values())
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 10);
    }

    // ── Top customers ──────────────────────────────────────────────────────
    const customerOrders = await db.order.findMany({
      where: { ...dateFilter, status: { not: "cancelled" } },
      select: {
        customerId: true,
        amountPaid: true,
        customer: { select: { name: true } },
      },
    });

    const customerMap = new Map<string, { name: string; orders: number; totalSpent: number }>();
    for (const o of customerOrders) {
      if (!o.customerId || !o.customer) continue;
      const existing = customerMap.get(o.customerId) ?? {
        name: o.customer.name,
        orders: 0,
        totalSpent: 0,
      };
      existing.orders += 1;
      existing.totalSpent += o.amountPaid;
      customerMap.set(o.customerId, existing);
    }

    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 10);

    // ── Comparison with previous period ────────────────────────────────────
    const prev = previousPeriod(from, to);
    const prevOrders = await db.order.findMany({
      where: { createdAt: { gte: prev.from, lte: prev.to } },
      select: { status: true, amountPaid: true },
    });

    let prevRevenue = 0;
    let prevOrderCount = 0;
    for (const o of prevOrders) {
      prevOrderCount++;
      if (o.status === "delivered") prevRevenue += o.amountPaid;
    }

    const comparison = {
      revenueChange: pct(totalRevenue, prevRevenue),
      ordersChange: pct(totalOrders, prevOrderCount),
    };

    return NextResponse.json({
      totalRevenue,
      pendingRevenue,
      cancelledRevenue,
      totalOrders,
      deliveredOrders,
      avgOrderValue,
      revenueByDay,
      topProducts,
      paymentBreakdown,
      statusBreakdown,
      topCustomers,
      comparison,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("Error en /api/reports:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
