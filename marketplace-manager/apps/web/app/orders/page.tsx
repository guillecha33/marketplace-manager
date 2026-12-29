"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Eye,
  Clock,
  Package,
  CheckCircle2,
  DollarSign,
  X,
  CreditCard,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface Order {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  paymentStatus: string;
  amountPaid: number;
  notes: string;
  shippingNotes: string;
  createdAt: string;
  customer: { id: string; name: string; phone: string } | null;
  itemCount: number;
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  paymentStatus: string;
  amountPaid: number;
  notes: string;
  shippingNotes: string;
  createdAt: string;
  customer: { id: string; name: string; phone: string; email: string } | null;
  items: {
    id: string;
    title: string;
    unitPrice: number;
    quantity: number;
    variant: string;
    subtotal: number;
  }[];
  createdBy: { id: string; name: string } | null;
}

interface Product {
  id: string;
  title: string;
  sku: string;
  price: number;
  salePrice: number | null;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
}

interface ItemRow {
  key: number;
  productId?: string;
  title: string;
  unitPrice: number;
  quantity: number;
  variant: string;
}

// ── Config de estados ───────────────────────────────────────────────────────

const ORDER_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  pending:    { label: "Pendiente",      className: "bg-yellow-100 text-yellow-800" },
  preparing:  { label: "En preparación", className: "bg-blue-100 text-blue-800" },
  shipped:    { label: "Enviado",        className: "bg-purple-100 text-purple-800" },
  delivered:  { label: "Entregado",      className: "bg-green-100 text-green-800" },
  cancelled:  { label: "Cancelado",      className: "bg-red-100 text-red-800" },
};

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  unpaid:  { label: "Sin pagar", className: "bg-red-100 text-red-800" },
  partial: { label: "Parcial",   className: "bg-orange-100 text-orange-800" },
  paid:    { label: "Pagado",    className: "bg-green-100 text-green-800" },
};

const STATUS_OPTIONS = [
  { value: "pending",    label: "Pendiente" },
  { value: "preparing",  label: "En preparación" },
  { value: "shipped",    label: "Enviado" },
  { value: "delivered",  label: "Entregado" },
  { value: "cancelled",  label: "Cancelado" },
];

function formatMoney(n: number): string {
  return `$${n.toFixed(2)}`;
}

// ── Componente principal ─────────────────────────────────────────────────────

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const [loading, setLoading] = useState(true);

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState<OrderDetail | null>(null);
  const [deleteOrder, setDeleteOrder] = useState<Order | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [statusChangeOrder, setStatusChangeOrder] = useState<Order | null>(null);
  const [newStatus, setNewStatus] = useState("");

  // Stats
  const [stats, setStats] = useState({ pending: 0, preparing: 0, deliveredMonth: 0, revenueMonth: 0 });

  const fetchOrders = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);
    if (paymentFilter) params.set("paymentStatus", paymentFilter);

    fetch(`/api/orders?${params}`)
      .then((r) => r.json())
      .then((data) => {
        const items: Order[] = data.orders ?? [];
        setOrders(items);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);

        // Compute stats from visible items
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        let pending = 0,
          preparing = 0,
          deliveredMonth = 0,
          revenueMonth = 0;
        for (const o of items) {
          if (o.status === "pending") pending++;
          if (o.status === "preparing") preparing++;
          const oDate = new Date(o.createdAt);
          if (oDate >= monthStart) {
            if (o.status === "delivered") deliveredMonth++;
            revenueMonth += o.amountPaid;
          }
        }
        setStats({ pending, preparing, deliveredMonth, revenueMonth });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search, statusFilter, paymentFilter]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleViewDetail = async (orderId: string) => {
    try {
      const res = await fetch(`/api/orders/${orderId}`);
      if (res.ok) {
        const data = await res.json();
        setDetailOrder(data);
      }
    } catch { /* ignore */ }
  };

  const handleDelete = async () => {
    if (!deleteOrder) return;
    await fetch(`/api/orders/${deleteOrder.id}`, { method: "DELETE" });
    setDeleteOrder(null);
    fetchOrders();
  };

  const handleRegisterPayment = async () => {
    if (!paymentOrder) return;
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) return;
    const newPaid = paymentOrder.amountPaid + amount;
    await fetch(`/api/orders/${paymentOrder.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountPaid: newPaid }),
    });
    setPaymentOrder(null);
    setPaymentAmount("");
    fetchOrders();
  };

  const handleStatusChange = async () => {
    if (!statusChangeOrder || !newStatus) return;
    await fetch(`/api/orders/${statusChangeOrder.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    setStatusChangeOrder(null);
    setNewStatus("");
    fetchOrders();
  };

  return (
    <div className="px-4 md:px-6 pb-6 max-w-7xl mx-auto">
      <PageHeader
        title="Pedidos"
        subtitle="Gestiona los pedidos y ventas de la tienda"
        actions={
          <Button
            className="bg-dm-gold text-white hover:bg-dm-gold/90"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4 mr-1" />
            Nuevo pedido
          </Button>
        }
      />

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Pendientes" value={stats.pending} icon={<Clock className="h-4 w-4" />} />
        <StatCard label="En preparación" value={stats.preparing} icon={<Package className="h-4 w-4" />} />
        <StatCard label="Entregados (mes)" value={stats.deliveredMonth} icon={<CheckCircle2 className="h-4 w-4" />} />
        <StatCard label="Ingresos del mes" value={formatMoney(stats.revenueMonth)} icon={<DollarSign className="h-4 w-4" />} />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between mb-4">
        <div className="flex gap-2 flex-1 w-full sm:w-auto flex-wrap">
          <div className="relative flex-1 min-w-0 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
            <Input
              placeholder="Buscar pedido o cliente..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter || "all"} onValueChange={(v) => { setStatusFilter(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={paymentFilter || "all"} onValueChange={(v) => { setPaymentFilter(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Pago" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="unpaid">Sin pagar</SelectItem>
              <SelectItem value="partial">Parcial</SelectItem>
              <SelectItem value="paid">Pagado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead># Orden</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead className="hidden md:table-cell">Productos</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right hidden md:table-cell">Pagado</TableHead>
              <TableHead className="hidden sm:table-cell">Estado pago</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="hidden lg:table-cell">Fecha</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={9}>
                    <div className="h-5 bg-dm-surface-2 rounded animate-pulse" />
                  </TableCell>
                </TableRow>
              ))
            ) : orders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-dm-text-muted py-8">
                  {search || statusFilter || paymentFilter
                    ? "No se encontraron pedidos con esos filtros"
                    : "No hay pedidos creados aún"}
                </TableCell>
              </TableRow>
            ) : (
              orders.map((order) => {
                const statusCfg = ORDER_STATUS_CONFIG[order.status] ?? ORDER_STATUS_CONFIG.pending;
                const paymentCfg = PAYMENT_STATUS_CONFIG[order.paymentStatus] ?? PAYMENT_STATUS_CONFIG.unpaid;
                return (
                  <TableRow key={order.id}>
                    <TableCell>
                      <span className="font-mono text-sm font-medium text-dm-text">
                        {order.orderNumber}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-dm-text truncate max-w-[150px] block">
                        {order.customer?.name ?? "Sin cliente"}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <span className="text-sm text-dm-text-muted">{order.itemCount}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="font-semibold text-dm-gold">{formatMoney(order.total)}</span>
                    </TableCell>
                    <TableCell className="text-right hidden md:table-cell">
                      <span className="text-sm">{formatMoney(order.amountPaid)}</span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", paymentCfg.className)}>
                        {paymentCfg.label}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", statusCfg.className)}>
                        {statusCfg.label}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-dm-text-muted">
                      {new Date(order.createdAt).toLocaleDateString("es-MX")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleViewDetail(order.id)} title="Ver detalle">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setStatusChangeOrder(order); setNewStatus(order.status); }} title="Cambiar estado">
                          <Package className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setPaymentOrder(order); setPaymentAmount(""); }} title="Registrar pago">
                          <CreditCard className="h-3.5 w-3.5" />
                        </Button>
                        {(order.status === "pending" || order.status === "cancelled") && (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600" onClick={() => setDeleteOrder(order)} title="Eliminar">
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-dm-text-muted mt-4">
          <span>{total} pedido{total !== 1 ? "s" : ""} en total</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>{page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Create order dialog */}
      <OrderFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={fetchOrders}
      />

      {/* Order detail dialog */}
      <Dialog open={!!detailOrder} onOpenChange={() => setDetailOrder(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Pedido {detailOrder?.orderNumber}</DialogTitle>
            <DialogDescription>
              Creado el {detailOrder ? new Date(detailOrder.createdAt).toLocaleString("es-MX") : ""}
              {detailOrder?.createdBy ? ` por ${detailOrder.createdBy.name}` : ""}
            </DialogDescription>
          </DialogHeader>
          {detailOrder && (
            <div className="space-y-4">
              {/* Customer info */}
              {detailOrder.customer && (
                <div className="p-3 bg-dm-bg rounded-lg">
                  <p className="text-sm font-medium text-dm-text">{detailOrder.customer.name}</p>
                  {detailOrder.customer.phone && (
                    <p className="text-xs text-dm-text-muted">{detailOrder.customer.phone}</p>
                  )}
                  {detailOrder.customer.email && (
                    <p className="text-xs text-dm-text-muted">{detailOrder.customer.email}</p>
                  )}
                </div>
              )}

              {/* Items */}
              <div>
                <p className="text-sm font-medium text-dm-text mb-2">Artículos</p>
                <div className="border border-dm-border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-dm-surface-2 text-dm-text-muted text-xs">
                        <th className="text-left px-3 py-2">Producto</th>
                        <th className="text-right px-3 py-2">Precio</th>
                        <th className="text-right px-3 py-2">Cant.</th>
                        <th className="text-right px-3 py-2">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailOrder.items.map((item) => (
                        <tr key={item.id} className="border-t border-dm-border">
                          <td className="px-3 py-2">
                            <span className="text-dm-text">{item.title}</span>
                            {item.variant && (
                              <span className="text-xs text-dm-text-muted block">{item.variant}</span>
                            )}
                          </td>
                          <td className="text-right px-3 py-2">{formatMoney(item.unitPrice)}</td>
                          <td className="text-right px-3 py-2">{item.quantity}</td>
                          <td className="text-right px-3 py-2 font-medium">{formatMoney(item.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payment summary */}
              <div className="p-3 bg-dm-bg rounded-lg space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-dm-text-muted">Subtotal</span>
                  <span>{formatMoney(detailOrder.subtotal)}</span>
                </div>
                {detailOrder.discount > 0 && (
                  <div className="flex justify-between text-red-500">
                    <span>Descuento</span>
                    <span>-{formatMoney(detailOrder.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-dm-text border-t border-dm-border pt-1">
                  <span>Total</span>
                  <span>{formatMoney(detailOrder.total)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-dm-text-muted">Pagado</span>
                  <span className="text-green-600">{formatMoney(detailOrder.amountPaid)}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span className="text-dm-text-muted">Restante</span>
                  <span className="text-dm-gold">{formatMoney(Math.max(0, detailOrder.total - detailOrder.amountPaid))}</span>
                </div>
              </div>

              {/* Notes */}
              {detailOrder.notes && (
                <div>
                  <p className="text-xs font-medium text-dm-text-muted mb-1">Notas</p>
                  <p className="text-sm text-dm-text">{detailOrder.notes}</p>
                </div>
              )}
              {detailOrder.shippingNotes && (
                <div>
                  <p className="text-xs font-medium text-dm-text-muted mb-1">Notas de envío</p>
                  <p className="text-sm text-dm-text">{detailOrder.shippingNotes}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Status change dialog */}
      <Dialog open={!!statusChangeOrder} onOpenChange={() => setStatusChangeOrder(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cambiar estado</DialogTitle>
            <DialogDescription>
              Pedido {statusChangeOrder?.orderNumber}
            </DialogDescription>
          </DialogHeader>
          <Select value={newStatus} onValueChange={setNewStatus}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusChangeOrder(null)}>Cancelar</Button>
            <Button className="bg-dm-gold text-white hover:bg-dm-gold/90" onClick={handleStatusChange}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Register payment dialog */}
      <Dialog open={!!paymentOrder} onOpenChange={() => setPaymentOrder(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar pago</DialogTitle>
            <DialogDescription>
              Pedido {paymentOrder?.orderNumber} — Resta {paymentOrder ? formatMoney(Math.max(0, paymentOrder.total - paymentOrder.amountPaid)) : ""}
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="pay-amount">Monto a registrar</Label>
            <Input
              id="pay-amount"
              type="number"
              min="0.01"
              step="0.01"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              placeholder="0.00"
              className="mt-1"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentOrder(null)}>Cancelar</Button>
            <Button className="bg-dm-gold text-white hover:bg-dm-gold/90" onClick={handleRegisterPayment} disabled={!paymentAmount || parseFloat(paymentAmount) <= 0}>
              Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleteOrder} onOpenChange={() => setDeleteOrder(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar pedido</DialogTitle>
            <DialogDescription>
              Se eliminará permanentemente el pedido <strong>{deleteOrder?.orderNumber}</strong> y todos sus artículos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOrder(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDelete}>Eliminar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-dm-text-muted mb-1">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="text-2xl font-bold text-dm-text">{value}</p>
    </Card>
  );
}

// ── Formulario de crear pedido ──────────────────────────────────────────────

let itemKeyCounter = 0;

function OrderFormDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Customer
  const [customerSearch, setCustomerSearch] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [showNewCustomer, setShowNewCustomer] = useState(false);

  // Items
  const [items, setItems] = useState<ItemRow[]>([]);
  const [productSearches, setProductSearches] = useState<Record<number, string>>({});
  const [productResults, setProductResults] = useState<Record<number, Product[]>>({});

  // Order fields
  const [discount, setDiscount] = useState("");
  const [notes, setNotes] = useState("");
  const [shippingNotes, setShippingNotes] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Reset on open
  useEffect(() => {
    if (open) {
      setCustomerSearch("");
      setCustomers([]);
      setSelectedCustomerId(null);
      setNewCustomerName("");
      setNewCustomerPhone("");
      setShowNewCustomer(false);
      setItems([{ key: ++itemKeyCounter, title: "", unitPrice: 0, quantity: 1, variant: "" }]);
      setProductSearches({});
      setProductResults({});
      setDiscount("");
      setNotes("");
      setShippingNotes("");
      setAmountPaid("");
      setError("");
    }
  }, [open]);

  // Search customers
  useEffect(() => {
    if (!customerSearch || customerSearch.length < 2) {
      setCustomers([]);
      return;
    }
    const timeout = setTimeout(() => {
      fetch(`/api/customers?search=${encodeURIComponent(customerSearch)}&limit=5`)
        .then((r) => r.json())
        .then((data) => setCustomers(data.customers ?? []))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(timeout);
  }, [customerSearch]);

  // Search products for a specific item
  const searchProducts = (key: number, query: string) => {
    setProductSearches((prev) => ({ ...prev, [key]: query }));
    if (!query || query.length < 2) {
      setProductResults((prev) => ({ ...prev, [key]: [] }));
      return;
    }
    fetch(`/api/products?search=${encodeURIComponent(query)}&limit=10`)
      .then((r) => r.json())
      .then((data) => {
        setProductResults((prev) => ({ ...prev, [key]: data.products ?? [] }));
      })
      .catch(() => {});
  };

  const selectProduct = (key: number, product: Product) => {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? {
              ...item,
              productId: product.id,
              title: product.title,
              unitPrice: product.salePrice ?? product.price,
            }
          : item
      )
    );
    setProductSearches((prev) => ({ ...prev, [key]: "" }));
    setProductResults((prev) => ({ ...prev, [key]: [] }));
  };

  const addItem = () => {
    setItems((prev) => [...prev, { key: ++itemKeyCounter, title: "", unitPrice: 0, quantity: 1, variant: "" }]);
  };

  const removeItem = (key: number) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  };

  const updateItem = (key: number, field: keyof ItemRow, value: string | number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, [field]: value } : item
      )
    );
  };

  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const discountNum = parseFloat(discount) || 0;
  const totalCalc = Math.max(0, subtotal - discountNum);
  const paidNum = parseFloat(amountPaid) || 0;
  const paymentStatusCalc = paidNum <= 0 ? "Sin pagar" : paidNum >= totalCalc ? "Pagado" : "Parcial";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const validItems = items.filter((i) => i.title.trim());
    if (validItems.length === 0) {
      setError("Agrega al menos un artículo con nombre");
      setSaving(false);
      return;
    }

    const body: Record<string, unknown> = {
      items: validItems.map((i) => ({
        productId: i.productId,
        title: i.title,
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        variant: i.variant,
      })),
    };

    if (selectedCustomerId) {
      body.customerId = selectedCustomerId;
    } else if (showNewCustomer && newCustomerName) {
      body.customerName = newCustomerName;
      body.customerPhone = newCustomerPhone;
    }

    if (discountNum > 0) body.discount = discountNum;
    if (notes) body.notes = notes;
    if (shippingNotes) body.shippingNotes = shippingNotes;
    if (paidNum > 0) body.amountPaid = paidNum;

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(
          typeof data.error === "string"
            ? data.error
            : Array.isArray(data.error)
              ? data.error.map((e: { message: string }) => e.message).join(", ")
              : "Error al guardar"
        );
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo pedido</DialogTitle>
          <DialogDescription>Crea un nuevo pedido de venta</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Customer section */}
          <div className="space-y-2">
            <Label>Cliente</Label>
            {selectedCustomerId ? (
              <div className="flex items-center gap-2 p-2 bg-dm-bg rounded-lg">
                <span className="text-sm text-dm-text flex-1">
                  {customers.find((c) => c.id === selectedCustomerId)?.name ?? newCustomerName}
                </span>
                <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedCustomerId(null)}>
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ) : showNewCustomer ? (
              <div className="space-y-2 p-3 bg-dm-bg rounded-lg">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-dm-text-muted">Nuevo cliente</span>
                  <Button type="button" variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setShowNewCustomer(false)}>
                    Cancelar
                  </Button>
                </div>
                <Input
                  placeholder="Nombre del cliente"
                  value={newCustomerName}
                  onChange={(e) => setNewCustomerName(e.target.value)}
                />
                <Input
                  placeholder="Teléfono (opcional)"
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
                  <Input
                    placeholder="Buscar cliente existente..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                {customers.length > 0 && (
                  <div className="border border-dm-border rounded-lg max-h-32 overflow-y-auto">
                    {customers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="w-full text-left px-3 py-2 hover:bg-dm-bg text-sm"
                        onClick={() => { setSelectedCustomerId(c.id); setCustomerSearch(""); }}
                      >
                        <span className="text-dm-text">{c.name}</span>
                        {c.phone && <span className="text-dm-text-muted ml-2">{c.phone}</span>}
                      </button>
                    ))}
                  </div>
                )}
                <Button type="button" variant="outline" size="sm" className="text-xs" onClick={() => setShowNewCustomer(true)}>
                  <Plus className="h-3 w-3 mr-1" />
                  Nuevo cliente
                </Button>
              </div>
            )}
          </div>

          {/* Items section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Artículos</Label>
              <Button type="button" variant="outline" size="sm" className="text-xs" onClick={addItem}>
                <Plus className="h-3 w-3 mr-1" />
                Agregar
              </Button>
            </div>
            <div className="space-y-3">
              {items.map((item) => (
                <div key={item.key} className="p-3 bg-dm-bg rounded-lg space-y-2">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 space-y-1">
                      <div className="relative">
                        <Input
                          placeholder="Buscar producto o escribir nombre..."
                          value={productSearches[item.key] ?? item.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateItem(item.key, "title", val);
                            searchProducts(item.key, val);
                          }}
                        />
                        {(productResults[item.key] ?? []).length > 0 && (
                          <div className="absolute z-10 mt-1 w-full border border-dm-border rounded-lg bg-dm-surface shadow-lg max-h-32 overflow-y-auto">
                            {productResults[item.key]!.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                className="w-full text-left px-3 py-2 hover:bg-dm-bg text-sm"
                                onClick={() => selectProduct(item.key, p)}
                              >
                                <span className="text-dm-text">{p.title}</span>
                                <span className="text-dm-text-muted ml-2">{formatMoney(p.salePrice ?? p.price)}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    {items.length > 1 && (
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-red-500 flex-shrink-0" onClick={() => removeItem(item.key)}>
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div>
                      <Label className="text-xs">Precio</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unitPrice || ""}
                        onChange={(e) => updateItem(item.key, "unitPrice", parseFloat(e.target.value) || 0)}
                        className="mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Cantidad</Label>
                      <Input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => updateItem(item.key, "quantity", parseInt(e.target.value) || 1)}
                        className="mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Variante</Label>
                      <Input
                        placeholder="Ej: M / Negro"
                        value={item.variant}
                        onChange={(e) => updateItem(item.key, "variant", e.target.value)}
                        className="mt-0.5"
                      />
                    </div>
                  </div>
                  <div className="text-right text-xs text-dm-text-muted">
                    Subtotal: <span className="font-medium text-dm-text">{formatMoney(item.unitPrice * item.quantity)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Discount + payment */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="order-discount">Descuento</Label>
              <Input
                id="order-discount"
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="0.00"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="order-paid">Monto pagado</Label>
              <Input
                id="order-paid"
                type="number"
                min="0"
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                placeholder="0.00"
                className="mt-1"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="order-notes">Notas</Label>
              <Input
                id="order-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notas del pedido"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="order-shipping">Notas de envío</Label>
              <Input
                id="order-shipping"
                value={shippingNotes}
                onChange={(e) => setShippingNotes(e.target.value)}
                placeholder="Dirección, indicaciones..."
                className="mt-1"
              />
            </div>
          </div>

          {/* Summary */}
          <div className="p-3 bg-dm-bg rounded-lg space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-dm-text-muted">Subtotal</span>
              <span>{formatMoney(subtotal)}</span>
            </div>
            {discountNum > 0 && (
              <div className="flex justify-between text-red-500">
                <span>Descuento</span>
                <span>-{formatMoney(discountNum)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-dm-text border-t border-dm-border pt-1">
              <span>Total</span>
              <span>{formatMoney(totalCalc)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-dm-text-muted">Estado de pago</span>
              <span className={cn(
                "px-2 py-0.5 rounded-full font-medium",
                paymentStatusCalc === "Pagado" ? "bg-green-100 text-green-800" :
                paymentStatusCalc === "Parcial" ? "bg-orange-100 text-orange-800" :
                "bg-red-100 text-red-800"
              )}>
                {paymentStatusCalc}
              </span>
            </div>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving} className="bg-dm-gold text-white hover:bg-dm-gold/90">
              {saving ? "Guardando..." : "Crear pedido"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
