/**
 * Herramientas controladas para el asistente IA del negocio.
 * El asistente NO tiene acceso SQL directo — solo puede invocar estas funciones predefinidas.
 */
import { db } from "@/lib/db";

export interface ToolResult {
  data: unknown;
  summary: string;
}

/** Ventas de un período */
export async function getSalesStats(period: "today" | "week" | "month" | "year"): Promise<ToolResult> {
  const now = new Date();
  const from = new Date();
  if (period === "today") from.setHours(0, 0, 0, 0);
  else if (period === "week") from.setDate(now.getDate() - 7);
  else if (period === "month") from.setMonth(now.getMonth() - 1);
  else from.setFullYear(now.getFullYear() - 1);

  const orders = await db.order.findMany({
    where: { createdAt: { gte: from }, status: { not: "cancelled" } },
    select: { total: true, amountPaid: true, status: true },
  });

  const total = orders.reduce((s, o) => s + o.total, 0);
  const paid = orders.reduce((s, o) => s + o.amountPaid, 0);
  const delivered = orders.filter((o) => o.status === "delivered").length;

  return {
    data: { period, orders: orders.length, delivered, totalRevenue: total, amountPaid: paid },
    summary: `${period}: ${orders.length} pedidos, $${paid.toFixed(2)} cobrados de $${total.toFixed(2)} total, ${delivered} entregados`,
  };
}

/** Productos más vendidos */
export async function getTopProducts(limit = 5): Promise<ToolResult> {
  const items = await db.orderItem.groupBy({
    by: ["productId"],
    where: { productId: { not: null }, order: { status: "delivered" } },
    _sum: { quantity: true, subtotal: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: limit,
  });

  const productIds = items.filter((i) => i.productId).map((i) => i.productId!);
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, title: true, price: true, stock: true },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const result = items.map((i) => ({
    title: productMap.get(i.productId!)?.title ?? "Desconocido",
    quantity: i._sum.quantity ?? 0,
    revenue: i._sum.subtotal ?? 0,
    stock: productMap.get(i.productId!)?.stock ?? 0,
  }));

  return {
    data: result,
    summary: `Top ${result.length} productos: ${result.map((r) => `${r.title} (${r.quantity} uds, $${r.revenue.toFixed(0)})`).join(", ")}`,
  };
}

/** Productos más rentables (con costPrice) */
export async function getMostProfitable(limit = 5): Promise<ToolResult> {
  const products = await db.product.findMany({
    where: { deletedAt: null, costPrice: { not: null, gt: 0 } },
    select: { id: true, title: true, price: true, salePrice: true, costPrice: true, stock: true },
    orderBy: { price: "desc" },
    take: 50,
  });

  const ranked = products
    .map((p) => {
      const effective = p.salePrice ?? p.price;
      const profit = effective - (p.costPrice ?? 0);
      return { title: p.title, price: effective, cost: p.costPrice!, profit, stock: p.stock };
    })
    .sort((a, b) => b.profit - a.profit)
    .slice(0, limit);

  return {
    data: ranked,
    summary: `Más rentables: ${ranked.map((r) => `${r.title} ($${r.profit.toFixed(0)}/ud)`).join(", ")}`,
  };
}

/** Productos sin movimiento */
export async function getStaleProducts(days = 30): Promise<ToolResult> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  const products = await db.product.findMany({
    where: { deletedAt: null, status: "ACTIVE", stock: { gt: 0 }, updatedAt: { lt: cutoff } },
    select: { title: true, sku: true, stock: true, price: true, updatedAt: true },
    orderBy: { updatedAt: "asc" },
    take: 10,
  });

  return {
    data: products,
    summary: `${products.length} productos sin movimiento en ${days} días: ${products.map((p) => p.title).join(", ")}`,
  };
}

/** Inventario actual */
export async function getInventoryStats(): Promise<ToolResult> {
  const [total, lowStock, outOfStock, totalValue] = await Promise.all([
    db.product.aggregate({ where: { deletedAt: null }, _sum: { stock: true } }),
    db.product.count({ where: { deletedAt: null, status: "ACTIVE", lowStockThreshold: { gt: 0 }, stock: { lte: 3 } } }),
    db.product.count({ where: { deletedAt: null, stock: 0, status: "ACTIVE" } }),
    db.product.findMany({
      where: { deletedAt: null, costPrice: { not: null, gt: 0 }, stock: { gt: 0 } },
      select: { costPrice: true, stock: true },
    }),
  ]);

  let investment = 0;
  for (const p of totalValue) investment += (p.costPrice ?? 0) * p.stock;

  return {
    data: { totalUnits: total._sum.stock ?? 0, lowStock, outOfStock, investment },
    summary: `Inventario: ${total._sum.stock ?? 0} unidades, ${outOfStock} agotados, ${lowStock} con stock bajo, $${investment.toFixed(0)} invertidos`,
  };
}

/** Gastos del período */
export async function getExpensesStats(period: "week" | "month" | "year"): Promise<ToolResult> {
  const from = new Date();
  if (period === "week") from.setDate(from.getDate() - 7);
  else if (period === "month") from.setMonth(from.getMonth() - 1);
  else from.setFullYear(from.getFullYear() - 1);

  const expenses = await db.expense.findMany({
    where: { date: { gte: from } },
    select: { amount: true, category: true },
  });

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const byCategory: Record<string, number> = {};
  for (const e of expenses) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
  }

  return {
    data: { total, count: expenses.length, byCategory },
    summary: `Gastos (${period}): $${total.toFixed(2)} en ${expenses.length} registros. Mayor: ${Object.entries(byCategory).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: $${v.toFixed(0)}`).join(", ")}`,
  };
}

/** Resumen de producto por nombre */
export async function findProduct(query: string): Promise<ToolResult> {
  const products = await db.product.findMany({
    where: {
      deletedAt: null,
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { sku: { contains: query, mode: "insensitive" } },
      ],
    },
    select: {
      title: true, sku: true, price: true, salePrice: true, costPrice: true,
      stock: true, status: true, category: true, season: true,
      _count: { select: { listings: true, variants: true } },
    },
    take: 5,
  });

  return {
    data: products,
    summary: products.length === 0
      ? `No se encontraron productos para "${query}"`
      : products.map((p) => `${p.title} (${p.sku}): $${p.price}, stock ${p.stock}, ${p._count.listings} publicaciones`).join("\n"),
  };
}

/** Clientes frecuentes */
export async function getTopCustomers(limit = 5): Promise<ToolResult> {
  const customers = await db.customer.findMany({
    include: {
      orders: { where: { status: { not: "cancelled" } }, select: { total: true, amountPaid: true } },
    },
    take: 50,
  });

  const ranked = customers
    .map((c) => ({
      name: c.name,
      phone: c.phone,
      orders: c.orders.length,
      totalSpent: c.orders.reduce((s, o) => s + o.amountPaid, 0),
    }))
    .filter((c) => c.orders > 0)
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, limit);

  return {
    data: ranked,
    summary: ranked.length === 0
      ? "Sin clientes con pedidos"
      : `Top ${ranked.length} clientes: ${ranked.map((c) => `${c.name} (${c.orders} pedidos, $${c.totalSpent.toFixed(0)})`).join(", ")}`,
  };
}

/** Productos sin borrador/contenido generado */
export async function getProductsWithoutContent(limit = 10): Promise<ToolResult> {
  const products = await db.product.findMany({
    where: { deletedAt: null, status: "ACTIVE", drafts: { none: {} } },
    select: { title: true, sku: true, price: true, stock: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return {
    data: products,
    summary: products.length === 0
      ? "Todos los productos activos tienen al menos un borrador"
      : `${products.length} productos sin contenido: ${products.map((p) => p.title).join(", ")}`,
  };
}

/** Publicaciones recientes */
export async function getRecentListings(limit = 10): Promise<ToolResult> {
  const listings = await db.listing.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      platform: true,
      createdAt: true,
      product: { select: { title: true } },
    },
  });

  return {
    data: listings,
    summary: listings.length === 0
      ? "Sin publicaciones recientes"
      : `Últimas ${listings.length} publicaciones: ${listings.map((l) => `${l.product.title} (${l.platform})`).join(", ")}`,
  };
}

/** Resumen general del negocio */
export async function getBusinessSummary(): Promise<ToolResult> {
  const [products, activeProducts, orders, revenue, expenses, lowStock] = await Promise.all([
    db.product.count({ where: { deletedAt: null } }),
    db.product.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    db.order.count({ where: { createdAt: { gte: new Date(Date.now() - 30 * 86400000) } } }),
    db.order.aggregate({
      where: { status: "delivered", createdAt: { gte: new Date(Date.now() - 30 * 86400000) } },
      _sum: { amountPaid: true },
    }),
    db.expense.aggregate({
      where: { date: { gte: new Date(Date.now() - 30 * 86400000) } },
      _sum: { amount: true },
    }),
    db.product.count({ where: { deletedAt: null, status: "ACTIVE", stock: 0 } }),
  ]);

  const rev = revenue._sum.amountPaid ?? 0;
  const exp = expenses._sum.amount ?? 0;

  return {
    data: { products, activeProducts, orders, revenue: rev, expenses: exp, profit: rev - exp, lowStock },
    summary: `Resumen 30 días: ${products} productos (${activeProducts} activos, ${lowStock} agotados), ${orders} pedidos, $${rev.toFixed(0)} ingresos, $${exp.toFixed(0)} gastos, $${(rev - exp).toFixed(0)} utilidad estimada`,
  };
}

/** Mapa de herramientas disponibles */
export const TOOL_DEFINITIONS = [
  { name: "getSalesStats", description: "Consultar ventas de un período (today/week/month/year)", params: "period: string" },
  { name: "getTopProducts", description: "Productos más vendidos por cantidad", params: "limit?: number" },
  { name: "getMostProfitable", description: "Productos con mayor margen de ganancia", params: "limit?: number" },
  { name: "getStaleProducts", description: "Productos sin movimiento en X días", params: "days?: number" },
  { name: "getInventoryStats", description: "Resumen del inventario actual", params: "none" },
  { name: "getExpensesStats", description: "Gastos por período", params: "period: string" },
  { name: "findProduct", description: "Buscar producto por nombre o SKU", params: "query: string" },
  { name: "getTopCustomers", description: "Clientes que más compran", params: "limit?: number" },
  { name: "getProductsWithoutContent", description: "Productos activos sin borrador/contenido generado", params: "limit?: number" },
  { name: "getRecentListings", description: "Publicaciones recientes por plataforma", params: "limit?: number" },
  { name: "getBusinessSummary", description: "Resumen general del negocio (30 días)", params: "none" },
];

export async function executeTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  switch (name) {
    case "getSalesStats": return getSalesStats(args.period as "today" | "week" | "month" | "year");
    case "getTopProducts": return getTopProducts(args.limit as number | undefined);
    case "getMostProfitable": return getMostProfitable(args.limit as number | undefined);
    case "getStaleProducts": return getStaleProducts(args.days as number | undefined);
    case "getInventoryStats": return getInventoryStats();
    case "getExpensesStats": return getExpensesStats(args.period as "week" | "month" | "year");
    case "findProduct": return findProduct(args.query as string);
    case "getTopCustomers": return getTopCustomers(args.limit as number | undefined);
    case "getProductsWithoutContent": return getProductsWithoutContent(args.limit as number | undefined);
    case "getRecentListings": return getRecentListings(args.limit as number | undefined);
    case "getBusinessSummary": return getBusinessSummary();
    default: return { data: null, summary: `Herramienta "${name}" no disponible` };
  }
}
