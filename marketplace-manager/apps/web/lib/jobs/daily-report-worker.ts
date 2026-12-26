/**
 * Worker de reporte diario.
 * Genera un resumen de actividad del día y lo almacena.
 */
import { db } from "@/lib/db";
import { createNotification } from "@/lib/notifications";

export interface DailyReport {
  date: string;
  orders: { total: number; delivered: number; pending: number; revenue: number };
  inventory: { lowStock: number; outOfStock: number; movements: number };
  publishing: { draftsCreated: number; published: number; queued: number };
  sync: { pulls: number; pushes: number; errors: number };
}

export async function generateDailyReport(): Promise<DailyReport> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const dateFilter = { createdAt: { gte: today, lt: tomorrow } };

  const [
    totalOrders,
    deliveredOrders,
    pendingOrders,
    orderRevenue,
    lowStockCount,
    outOfStockCount,
    movementsCount,
    draftsCreated,
    publishedListings,
    queuedItems,
    syncPulls,
    syncPushes,
    syncErrors,
  ] = await Promise.all([
    db.order.count({ where: dateFilter }),
    db.order.count({ where: { ...dateFilter, status: "delivered" } }),
    db.order.count({ where: { ...dateFilter, status: "pending" } }),
    db.order.aggregate({ where: { ...dateFilter, status: "delivered" }, _sum: { amountPaid: true } }),
    db.product.count({
      where: { deletedAt: null, status: "ACTIVE", lowStockThreshold: { gt: 0 }, stock: { lte: 3 } },
    }),
    db.product.count({ where: { deletedAt: null, status: "ACTIVE", stock: 0 } }),
    db.inventoryMovement.count({ where: dateFilter }),
    db.listingDraft.count({ where: { generatedAt: { gte: today, lt: tomorrow } } }),
    db.listing.count({ where: { ...dateFilter, status: "PUBLISHED" } }),
    db.publishQueue.count({ where: { ...dateFilter, status: "queued" } }),
    db.syncLog.count({ where: { ...dateFilter, direction: "store_to_manager" } }),
    db.syncLog.count({ where: { ...dateFilter, direction: "manager_to_store" } }),
    db.syncLog.count({ where: { ...dateFilter, operation: "error" } }),
  ]);

  // Generar notificación de resumen diario
  const rev = orderRevenue._sum.amountPaid ?? 0;
  const parts: string[] = [];
  if (totalOrders > 0) parts.push(`${totalOrders} pedidos ($${rev.toFixed(0)})`);
  if (outOfStockCount > 0) parts.push(`${outOfStockCount} agotados`);
  if (lowStockCount > 0) parts.push(`${lowStockCount} stock bajo`);
  if (publishedListings > 0) parts.push(`${publishedListings} publicados`);
  if (syncErrors > 0) parts.push(`${syncErrors} errores sync`);

  await createNotification({
    type: syncErrors > 0 || outOfStockCount > 0 ? "warning" : "info",
    title: `Resumen del día — ${today.toLocaleDateString("es-MX", { day: "2-digit", month: "short" })}`,
    message: parts.length > 0 ? parts.join(" · ") : "Sin actividad registrada",
    link: "/reports",
  }).catch(() => {});

  return {
    date: today.toISOString().split("T")[0],
    orders: {
      total: totalOrders,
      delivered: deliveredOrders,
      pending: pendingOrders,
      revenue: orderRevenue._sum.amountPaid ?? 0,
    },
    inventory: {
      lowStock: lowStockCount,
      outOfStock: outOfStockCount,
      movements: movementsCount,
    },
    publishing: {
      draftsCreated,
      published: publishedListings,
      queued: queuedItems,
    },
    sync: {
      pulls: syncPulls,
      pushes: syncPushes,
      errors: syncErrors,
    },
  };
}
