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

    // ── Rentabilidad — utilidad real basada en costPrice ──────────────────
    const deliveredItems = await db.orderItem.findMany({
      where: {
        order: { ...dateFilter, status: "delivered" },
        productId: { not: null },
      },
      select: {
        productId: true,
        unitPrice: true,
        quantity: true,
        subtotal: true,
      },
    });

    // Obtener costPrice de todos los productos vendidos
    const soldProductIds = [...new Set(deliveredItems.filter(i => i.productId).map(i => i.productId!))];
    const productsWithCost = soldProductIds.length > 0
      ? await db.product.findMany({
          where: { id: { in: soldProductIds } },
          select: { id: true, costPrice: true, title: true },
        })
      : [];
    const costMap = new Map(productsWithCost.map(p => [p.id, p.costPrice]));

    let totalCost = 0;
    let totalRevenueFromItems = 0;
    let itemsWithCost = 0;
    let itemsWithoutCost = 0;
    const productProfitability: { productId: string; title: string; revenue: number; cost: number; profit: number; quantity: number }[] = [];
    const profitMap = new Map<string, { title: string; revenue: number; cost: number; quantity: number }>();

    for (const item of deliveredItems) {
      totalRevenueFromItems += item.subtotal;
      const cost = item.productId ? costMap.get(item.productId) : null;
      if (cost != null && cost > 0) {
        const itemCost = cost * item.quantity;
        totalCost += itemCost;
        itemsWithCost += item.quantity;

        if (item.productId) {
          const existing = profitMap.get(item.productId) ?? {
            title: productsWithCost.find(p => p.id === item.productId)?.title ?? "Desconocido",
            revenue: 0, cost: 0, quantity: 0,
          };
          existing.revenue += item.subtotal;
          existing.cost += itemCost;
          existing.quantity += item.quantity;
          profitMap.set(item.productId, existing);
        }
      } else {
        itemsWithoutCost += item.quantity;
      }
    }

    for (const [productId, data] of profitMap) {
      productProfitability.push({
        productId,
        title: data.title,
        revenue: data.revenue,
        cost: data.cost,
        profit: data.revenue - data.cost,
        quantity: data.quantity,
      });
    }

    const grossProfit = totalRevenueFromItems - totalCost;
    const grossMarginPct = totalRevenueFromItems > 0 ? (grossProfit / totalRevenueFromItems) * 100 : 0;

    // Productos con pérdida (margen negativo)
    const productsAtLoss = productProfitability
      .filter(p => p.profit < 0)
      .sort((a, b) => a.profit - b.profit);

    // Más rentables
    const mostProfitable = [...productProfitability]
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 10);

    // Inventario invertido (capital en stock)
    const inventoryValue = await db.product.aggregate({
      where: { deletedAt: null, costPrice: { not: null, gt: 0 }, stock: { gt: 0 } },
      _sum: { stock: true },
    });
    const productsWithStock = await db.product.findMany({
      where: { deletedAt: null, costPrice: { not: null, gt: 0 }, stock: { gt: 0 } },
      select: { costPrice: true, stock: true },
    });
    let inventoryInvestment = 0;
    for (const p of productsWithStock) {
      inventoryInvestment += (p.costPrice ?? 0) * p.stock;
    }

    // Rentabilidad por canal — basada en listings publicados
    const listings = await db.listing.findMany({
      where: { ...dateFilter, status: "PUBLISHED" },
      select: { platform: true, productId: true },
    });

    const commissions = await db.channelCommission.findMany({ where: { active: true } });
    const commissionMap = new Map(commissions.map((c) => [c.platform, c]));

    const channelStats: Record<string, { listings: number; revenue: number; cost: number; commission: number; profit: number }> = {};
    for (const listing of listings) {
      const platform = listing.platform || "facebook";
      if (!channelStats[platform]) {
        channelStats[platform] = { listings: 0, revenue: 0, cost: 0, commission: 0, profit: 0 };
      }
      channelStats[platform].listings++;
    }

    // Enriquecer con datos de OrderItems por producto publicado en cada canal
    for (const [platform, stats] of Object.entries(channelStats)) {
      const cm = commissionMap.get(platform);
      if (cm && stats.revenue > 0) {
        stats.commission = (stats.revenue * cm.commissionPct / 100) + (cm.fixedFee * stats.listings);
        stats.profit = stats.revenue - stats.cost - stats.commission;
      }
    }

    const profitability = {
      totalRevenueFromItems,
      totalCost,
      grossProfit,
      grossMarginPct: Math.round(grossMarginPct * 10) / 10,
      itemsWithCost,
      itemsWithoutCost,
      productsAtLoss,
      mostProfitable,
      inventoryInvestment,
      inventoryUnits: inventoryValue._sum.stock ?? 0,
      byChannel: channelStats,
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
      profitability,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("Error en /api/reports:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
