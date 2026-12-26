"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Download,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Clock,
  Package,
  ShoppingCart,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface ReportData {
  totalRevenue: number;
  pendingRevenue: number;
  cancelledRevenue: number;
  totalOrders: number;
  deliveredOrders: number;
  avgOrderValue: number;
  revenueByDay: { date: string; revenue: number; orders: number }[];
  topProducts: { title: string; productId: string | null; quantity: number; revenue: number }[];
  paymentBreakdown: { paid: number; partial: number; unpaid: number };
  statusBreakdown: Record<string, number>;
  topCustomers: { name: string; orders: number; totalSpent: number }[];
  comparison: { revenueChange: number; ordersChange: number };
  profitability?: {
    totalRevenueFromItems: number;
    totalCost: number;
    grossProfit: number;
    grossMarginPct: number;
    itemsWithCost: number;
    itemsWithoutCost: number;
    productsAtLoss: { productId: string; title: string; revenue: number; cost: number; profit: number; quantity: number }[];
    mostProfitable: { productId: string; title: string; revenue: number; cost: number; profit: number; quantity: number }[];
    inventoryInvestment: number;
    inventoryUnits: number;
    byChannel?: Record<string, { listings: number; revenue: number; cost: number; commission: number; profit: number }>;
  };
}

type Period = "7" | "30" | "90" | "custom";

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  preparing: "Preparando",
  shipped: "Enviado",
  delivered: "Entregado",
  cancelled: "Cancelado",
};

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  preparing: "bg-blue-100 text-blue-800",
  shipped: "bg-purple-100 text-purple-800",
  delivered: "bg-green-100 text-green-800",
  cancelled: "bg-red-100 text-red-800",
};

// ── Componentes auxiliares ───────────────────────────────────────────────────

function SummaryCard({
  label,
  value,
  icon: Icon,
  color,
  change,
}: {
  label: string;
  value: string;
  icon: React.ElementType;
  color: string;
  change?: number;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div
          className={cn(
            "w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0",
            color
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
        {change !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-xs font-medium px-1.5 py-0.5 rounded-full",
              change >= 0
                ? "bg-green-50 text-green-700"
                : "bg-red-50 text-red-700"
            )}
          >
            {change >= 0 ? (
              <TrendingUp className="h-3 w-3" />
            ) : (
              <TrendingDown className="h-3 w-3" />
            )}
            {change >= 0 ? "+" : ""}
            {change}%
          </span>
        )}
      </div>
      <p className="mt-3 text-2xl font-bold text-dm-text">{value}</p>
      <p className="text-sm text-dm-text-muted">{label}</p>
    </Card>
  );
}

function RevenueChart({ data }: { data: { date: string; revenue: number; orders: number }[] }) {
  if (data.length === 0) return null;

  const maxRevenue = Math.max(...data.map((d) => d.revenue), 1);
  const chartHeight = 200;
  const barWidth = Math.max(4, Math.min(32, (800 - data.length * 2) / data.length));
  const totalWidth = data.length * (barWidth + 2);

  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold text-dm-text mb-4">Ingresos por d&iacute;a</h3>
      <div className="overflow-x-auto">
        <svg
          width={Math.max(totalWidth, 300)}
          height={chartHeight + 40}
          className="w-full"
          viewBox={`0 0 ${Math.max(totalWidth, 300)} ${chartHeight + 40}`}
          preserveAspectRatio="xMinYMid meet"
        >
          {/* Y axis lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
            const y = chartHeight - chartHeight * pct;
            return (
              <g key={pct}>
                <line
                  x1={0}
                  y1={y}
                  x2={Math.max(totalWidth, 300)}
                  y2={y}
                  stroke="#e5e7eb"
                  strokeDasharray="4 2"
                />
                <text x={0} y={y - 4} fontSize={9} fill="#9ca3af">
                  {formatPrice(maxRevenue * pct)}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {data.map((d, i) => {
            const h = (d.revenue / maxRevenue) * (chartHeight - 20);
            const x = i * (barWidth + 2);
            const y = chartHeight - h;

            return (
              <g key={d.date}>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={Math.max(h, 0)}
                  rx={2}
                  className="fill-dm-gold"
                  opacity={0.85}
                >
                  <title>
                    {d.date}: {formatPrice(d.revenue)} ({d.orders} pedidos)
                  </title>
                </rect>
                {/* X axis label — show every Nth label to avoid overlap */}
                {(data.length <= 15 || i % Math.ceil(data.length / 10) === 0) && (
                  <text
                    x={x + barWidth / 2}
                    y={chartHeight + 14}
                    fontSize={8}
                    fill="#9ca3af"
                    textAnchor="middle"
                  >
                    {d.date.slice(5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}

function PaymentBreakdown({
  breakdown,
}: {
  breakdown: { paid: number; partial: number; unpaid: number };
}) {
  const total = breakdown.paid + breakdown.partial + breakdown.unpaid;
  if (total === 0) return null;

  const items = [
    { label: "Cobrado", value: breakdown.paid, color: "bg-green-500" },
    { label: "Parcial", value: breakdown.partial, color: "bg-yellow-500" },
    { label: "Sin pagar", value: breakdown.unpaid, color: "bg-red-500" },
  ];

  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold text-dm-text mb-4">Desglose de pagos</h3>
      {/* Progress bar */}
      <div className="flex h-3 rounded-full overflow-hidden bg-dm-surface-2 mb-4">
        {items.map((item) => {
          const pct = (item.value / total) * 100;
          if (pct === 0) return null;
          return (
            <div
              key={item.label}
              className={cn("h-full", item.color)}
              style={{ width: `${pct}%` }}
            />
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {items.map((item) => (
          <div key={item.label} className="text-center">
            <div className="flex items-center justify-center gap-1.5 mb-1">
              <span className={cn("w-2 h-2 rounded-full", item.color)} />
              <span className="text-xs text-dm-text-muted">{item.label}</span>
            </div>
            <p className="text-sm font-semibold text-dm-text">{formatPrice(item.value)}</p>
            <p className="text-xs text-dm-text-muted">
              {total > 0 ? Math.round((item.value / total) * 100) : 0}%
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ── Pagina principal ─────────────────────────────────────────────────────────

export default function ReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>("30");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (period === "custom" && customFrom && customTo) {
        params.set("from", customFrom);
        params.set("to", customTo);
      }
      const res = await fetch(`/api/reports?${params}`);
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, [period, customFrom, customTo]);

  useEffect(() => {
    if (period === "custom" && (!customFrom || !customTo)) return;
    fetchData();
  }, [fetchData, period, customFrom, customTo]);

  const handleExport = () => {
    const params = new URLSearchParams({ format: "csv", period });
    if (period === "custom" && customFrom && customTo) {
      params.set("from", customFrom);
      params.set("to", customTo);
    }
    window.open(`/api/reports/export?${params}`, "_blank");
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 pb-24 md:pb-8">
      <PageHeader
        title="Reportes"
        subtitle="Análisis de ventas y rendimiento"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            className="gap-1.5"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
        }
      />

      {/* Period selector */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {(["7", "30", "90"] as const).map((p) => (
          <Button
            key={p}
            variant={period === p ? "default" : "outline"}
            size="sm"
            onClick={() => setPeriod(p)}
            className={period === p ? "bg-dm-gold hover:bg-dm-gold-dark text-white" : ""}
          >
            {p} d&iacute;as
          </Button>
        ))}
        <Button
          variant={period === "custom" ? "default" : "outline"}
          size="sm"
          onClick={() => setPeriod("custom")}
          className={period === "custom" ? "bg-dm-gold hover:bg-dm-gold-dark text-white" : ""}
        >
          Personalizado
        </Button>

        {period === "custom" && (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="w-36 h-8 text-xs"
            />
            <span className="text-dm-text-muted text-xs">a</span>
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="w-36 h-8 text-xs"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-dm-gold" />
        </div>
      ) : !data ? (
        <p className="text-center text-dm-text-muted py-20">
          No se pudieron cargar los datos.
        </p>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <SummaryCard
              label="Ingresos cobrados"
              value={formatPrice(data.totalRevenue)}
              icon={DollarSign}
              color="bg-green-100 text-green-700"
              change={data.comparison.revenueChange}
            />
            <SummaryCard
              label="Ingresos pendientes"
              value={formatPrice(data.pendingRevenue)}
              icon={Clock}
              color="bg-orange-100 text-orange-700"
            />
            <SummaryCard
              label="Pedidos entregados"
              value={String(data.deliveredOrders)}
              icon={Package}
              color="bg-blue-100 text-blue-700"
            />
            <SummaryCard
              label="Ticket promedio"
              value={formatPrice(data.avgOrderValue)}
              icon={ShoppingCart}
              color="bg-dm-surface-2 text-dm-gold"
            />
          </div>

          {/* Revenue chart */}
          <div className="mb-6">
            <RevenueChart data={data.revenueByDay} />
          </div>

          {/* Two column: Top products + Top customers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            {/* Top products */}
            <Card className="p-5">
              <h3 className="text-sm font-semibold text-dm-text mb-3">
                Top Productos
              </h3>
              {data.topProducts.length === 0 ? (
                <p className="text-sm text-dm-text-muted py-4 text-center">
                  Sin datos en este periodo
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Producto</TableHead>
                        <TableHead className="text-xs text-right">Cant.</TableHead>
                        <TableHead className="text-xs text-right">Ingresos</TableHead>
                        <TableHead className="text-xs text-right">%</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.topProducts.map((p, i) => {
                        const totalProductRevenue = data.topProducts.reduce(
                          (s, x) => s + x.revenue,
                          0
                        );
                        const pct =
                          totalProductRevenue > 0
                            ? Math.round((p.revenue / totalProductRevenue) * 100)
                            : 0;
                        return (
                          <TableRow key={i}>
                            <TableCell className="text-xs font-medium max-w-[180px] truncate">
                              {p.title}
                            </TableCell>
                            <TableCell className="text-xs text-right">{p.quantity}</TableCell>
                            <TableCell className="text-xs text-right">
                              {formatPrice(p.revenue)}
                            </TableCell>
                            <TableCell className="text-xs text-right">{pct}%</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>

            {/* Top customers */}
            <Card className="p-5">
              <h3 className="text-sm font-semibold text-dm-text mb-3">
                Top Clientes
              </h3>
              {data.topCustomers.length === 0 ? (
                <p className="text-sm text-dm-text-muted py-4 text-center">
                  Sin datos en este periodo
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Nombre</TableHead>
                        <TableHead className="text-xs text-right">Pedidos</TableHead>
                        <TableHead className="text-xs text-right">Total gastado</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.topCustomers.map((c, i) => (
                        <TableRow key={i}>
                          <TableCell className="text-xs font-medium max-w-[180px] truncate">
                            {c.name}
                          </TableCell>
                          <TableCell className="text-xs text-right">{c.orders}</TableCell>
                          <TableCell className="text-xs text-right">
                            {formatPrice(c.totalSpent)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Card>
          </div>

          {/* Bottom: Status breakdown + Payment breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Status breakdown */}
            <Card className="p-5">
              <h3 className="text-sm font-semibold text-dm-text mb-4">
                Pedidos por estado
              </h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(data.statusBreakdown).map(([status, count]) => (
                  <span
                    key={status}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium",
                      STATUS_COLORS[status] ?? "bg-gray-100 text-gray-800"
                    )}
                  >
                    {STATUS_LABELS[status] ?? status}
                    <span className="font-bold">{count}</span>
                  </span>
                ))}
                {Object.keys(data.statusBreakdown).length === 0 && (
                  <p className="text-sm text-dm-text-muted">Sin pedidos en este periodo</p>
                )}
              </div>
            </Card>

            {/* Payment breakdown */}
            <PaymentBreakdown breakdown={data.paymentBreakdown} />
          </div>

          {/* Profitability section */}
          {data.profitability && (
            <>
              <h2 className="text-lg font-semibold text-dm-text mt-8 mb-4">Rentabilidad</h2>

              {/* Profitability summary cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <SummaryCard
                  icon={DollarSign}
                  color={data.profitability.grossProfit >= 0 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}
                  value={formatPrice(data.profitability.grossProfit)}
                  label="Utilidad bruta"
                  change={data.profitability.grossMarginPct}
                />
                <SummaryCard
                  icon={Package}
                  color="bg-orange-100 text-orange-700"
                  value={formatPrice(data.profitability.totalCost)}
                  label="Costo de ventas"
                />
                <SummaryCard
                  icon={ShoppingCart}
                  color="bg-blue-100 text-blue-700"
                  value={formatPrice(data.profitability.inventoryInvestment)}
                  label="Capital en inventario"
                />
                <SummaryCard
                  icon={Package}
                  color="bg-purple-100 text-purple-700"
                  value={`${data.profitability.inventoryUnits}`}
                  label="Unidades en stock"
                />
              </div>

              {data.profitability.itemsWithoutCost > 0 && (
                <div className="mb-4 px-4 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-sm">
                  {data.profitability.itemsWithoutCost} unidades vendidas sin costo registrado — la utilidad real puede ser diferente.
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Most profitable */}
                <Card className="p-5">
                  <h3 className="text-sm font-semibold text-dm-text mb-3">Más rentables</h3>
                  {data.profitability.mostProfitable.length === 0 ? (
                    <p className="text-sm text-dm-text-muted">Sin datos de costo</p>
                  ) : (
                    <div className="space-y-2">
                      {data.profitability.mostProfitable.map((p) => (
                        <div key={p.productId} className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate max-w-[200px]">{p.title}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs text-dm-text-muted">{p.quantity} uds</span>
                            <span className="font-semibold text-green-600">{formatPrice(p.profit)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Products at loss */}
                <Card className="p-5">
                  <h3 className="text-sm font-semibold text-dm-text mb-3">
                    Productos con pérdida
                    {data.profitability.productsAtLoss.length > 0 && (
                      <span className="ml-2 text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">
                        {data.profitability.productsAtLoss.length}
                      </span>
                    )}
                  </h3>
                  {data.profitability.productsAtLoss.length === 0 ? (
                    <p className="text-sm text-green-600">Sin productos con pérdida</p>
                  ) : (
                    <div className="space-y-2">
                      {data.profitability.productsAtLoss.map((p) => (
                        <div key={p.productId} className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate max-w-[200px]">{p.title}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs text-dm-text-muted">{p.quantity} uds</span>
                            <span className="font-semibold text-red-600">{formatPrice(p.profit)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              {/* Rentabilidad por canal */}
              {data.profitability.byChannel && Object.keys(data.profitability.byChannel).length > 0 && (
                <Card className="p-5 mt-6">
                  <h3 className="text-sm font-semibold text-dm-text mb-3">Publicaciones por canal</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-gray-500 border-b">
                          <th className="text-left py-2">Canal</th>
                          <th className="text-right py-2">Publicaciones</th>
                          <th className="text-right py-2">Comisión est.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(data.profitability.byChannel).map(([platform, ch]) => (
                          <tr key={platform} className="border-b last:border-0">
                            <td className="py-2 font-medium capitalize">{platform}</td>
                            <td className="text-right">{ch.listings}</td>
                            <td className="text-right text-gray-500">
                              {ch.commission > 0 ? formatPrice(ch.commission) : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
