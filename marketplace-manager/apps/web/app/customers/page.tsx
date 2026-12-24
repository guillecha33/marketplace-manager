"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Pencil,
  Eye,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  createdAt: string;
}

interface CustomerDetail {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  createdAt: string;
  orders: {
    id: string;
    orderNumber: string;
    status: string;
    total: number;
    paymentStatus: string;
    createdAt: string;
    _count: { items: number };
  }[];
}

function formatMoney(n: number): string {
  return `$${n.toFixed(2)}`;
}

const ORDER_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  pending:    { label: "Pendiente",      className: "bg-yellow-100 text-yellow-800" },
  preparing:  { label: "En preparación", className: "bg-blue-100 text-blue-800" },
  shipped:    { label: "Enviado",        className: "bg-purple-100 text-purple-800" },
  delivered:  { label: "Entregado",      className: "bg-green-100 text-green-800" },
  cancelled:  { label: "Cancelado",      className: "bg-red-100 text-red-800" },
};

// ── Componente principal ─────────────────────────────────────────────────────

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<CustomerDetail | null>(null);

  const fetchCustomers = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (search) params.set("search", search);

    fetch(`/api/customers?${params}`)
      .then((r) => r.json())
      .then((data) => {
        setCustomers(data.customers ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const handleViewDetail = async (customerId: string) => {
    try {
      const res = await fetch(`/api/customers/${customerId}`);
      if (res.ok) {
        const data = await res.json();
        setDetailCustomer(data);
      }
    } catch { /* ignore */ }
  };

  return (
    <div className="px-4 md:px-6 pb-6 max-w-7xl mx-auto">
      <PageHeader
        title="Clientes"
        subtitle="Gestiona la información de tus clientes"
        actions={
          <Button
            className="bg-dm-gold text-white hover:bg-dm-gold/90"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4 mr-1" />
            Nuevo cliente
          </Button>
        }
      />

      {/* Toolbar */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
          <Input
            placeholder="Buscar por nombre, teléfono o email..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
      </div>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead className="hidden md:table-cell">Teléfono</TableHead>
              <TableHead className="hidden md:table-cell">Email</TableHead>
              <TableHead className="text-right">Pedidos</TableHead>
              <TableHead className="text-right hidden md:table-cell">Total gastado</TableHead>
              <TableHead className="hidden lg:table-cell">Último pedido</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <div className="h-5 bg-dm-surface-2 rounded animate-pulse" />
                  </TableCell>
                </TableRow>
              ))
            ) : customers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-dm-text-muted py-8">
                  {search
                    ? "No se encontraron clientes con esa búsqueda"
                    : "No hay clientes registrados aún"}
                </TableCell>
              </TableRow>
            ) : (
              customers.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell>
                    <span className="font-medium text-sm text-dm-text">{customer.name}</span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="text-sm text-dm-text-muted">{customer.phone || "—"}</span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="text-sm text-dm-text-muted">{customer.email || "—"}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="text-sm font-medium">{customer.orderCount}</span>
                  </TableCell>
                  <TableCell className="text-right hidden md:table-cell">
                    <span className="text-sm font-semibold text-dm-gold">
                      {formatMoney(customer.totalSpent)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-xs text-dm-text-muted">
                    {customer.lastOrderAt
                      ? new Date(customer.lastOrderAt).toLocaleDateString("es-MX")
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleViewDetail(customer.id)} title="Ver historial">
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditCustomer(customer)} title="Editar">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-dm-text-muted mt-4">
          <span>{total} cliente{total !== 1 ? "s" : ""} en total</span>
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

      {/* Create customer dialog */}
      <CustomerFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={fetchCustomers}
      />

      {/* Edit customer dialog */}
      {editCustomer && (
        <CustomerFormDialog
          open={!!editCustomer}
          onClose={() => setEditCustomer(null)}
          onSaved={fetchCustomers}
          customer={editCustomer}
        />
      )}

      {/* Customer detail dialog */}
      <Dialog open={!!detailCustomer} onOpenChange={() => setDetailCustomer(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detailCustomer?.name}</DialogTitle>
            <DialogDescription>
              {detailCustomer?.phone && `Tel: ${detailCustomer.phone}`}
              {detailCustomer?.phone && detailCustomer?.email && " — "}
              {detailCustomer?.email && `Email: ${detailCustomer.email}`}
            </DialogDescription>
          </DialogHeader>
          {detailCustomer && (
            <div className="space-y-4">
              {detailCustomer.notes && (
                <div>
                  <p className="text-xs font-medium text-dm-text-muted mb-1">Notas</p>
                  <p className="text-sm text-dm-text">{detailCustomer.notes}</p>
                </div>
              )}

              <div>
                <p className="text-sm font-medium text-dm-text mb-2">
                  Historial de pedidos ({detailCustomer.orders.length})
                </p>
                {detailCustomer.orders.length === 0 ? (
                  <p className="text-sm text-dm-text-muted">Sin pedidos aún</p>
                ) : (
                  <div className="border border-dm-border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-dm-surface-2 text-dm-text-muted text-xs">
                          <th className="text-left px-3 py-2"># Orden</th>
                          <th className="text-left px-3 py-2">Estado</th>
                          <th className="text-right px-3 py-2">Total</th>
                          <th className="text-right px-3 py-2">Fecha</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailCustomer.orders.map((order) => {
                          const statusCfg = ORDER_STATUS_CONFIG[order.status] ?? ORDER_STATUS_CONFIG.pending;
                          return (
                            <tr key={order.id} className="border-t border-dm-border">
                              <td className="px-3 py-2 font-mono text-xs">{order.orderNumber}</td>
                              <td className="px-3 py-2">
                                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", statusCfg.className)}>
                                  {statusCfg.label}
                                </span>
                              </td>
                              <td className="text-right px-3 py-2 font-medium">{formatMoney(order.total)}</td>
                              <td className="text-right px-3 py-2 text-xs text-dm-text-muted">
                                {new Date(order.createdAt).toLocaleDateString("es-MX")}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Formulario de crear/editar cliente ──────────────────────────────────────

function CustomerFormDialog({
  open,
  onClose,
  onSaved,
  customer,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  customer?: Customer;
}) {
  const isEdit = !!customer;

  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const body = { name, phone, email, notes };

    try {
      const url = isEdit ? `/api/customers/${customer!.id}` : "/api/customers";
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
          <DialogDescription>
            {isEdit ? "Modifica los datos del cliente" : "Registra un nuevo cliente"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="cust-name">Nombre *</Label>
            <Input
              id="cust-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre del cliente"
              required
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="cust-phone">Teléfono</Label>
            <Input
              id="cust-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Teléfono"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="cust-email">Email</Label>
            <Input
              id="cust-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="cust-notes">Notas</Label>
            <Input
              id="cust-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas sobre el cliente"
              className="mt-1"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving || !name} className="bg-dm-gold text-white hover:bg-dm-gold/90">
              {saving ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear cliente"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
