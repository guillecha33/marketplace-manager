"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, ClipboardList, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { formatPrice, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface PurchaseOrder {
  id: string;
  orderNumber: string;
  status: string;
  total: number;
  createdAt: string;
  orderedAt: string | null;
  receivedAt: string | null;
  supplier: { name: string };
  _count: { items: number };
}

interface Supplier {
  id: string;
  name: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: "Borrador", color: "bg-gray-100 text-gray-700" },
  ordered: { label: "Ordenada", color: "bg-blue-100 text-blue-700" },
  partial: { label: "Parcial", color: "bg-amber-100 text-amber-700" },
  received: { label: "Recibida", color: "bg-green-100 text-green-700" },
  cancelled: { label: "Cancelada", color: "bg-red-100 text-red-700" },
};

export default function PurchaseOrdersPage() {
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [newOrder, setNewOrder] = useState({ supplierId: "", notes: "", shipping: "0" });
  const [newItems, setNewItems] = useState([{ description: "", quantity: "1", unitCost: "0" }]);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const params = filterStatus !== "all" ? `?status=${filterStatus}` : "";
    fetch(`/api/purchase-orders${params}`)
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));

    fetch("/api/suppliers")
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setSuppliers(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [filterStatus]);

  const addItem = () => setNewItems([...newItems, { description: "", quantity: "1", unitCost: "0" }]);

  const handleCreate = async () => {
    if (!newOrder.supplierId) {
      toast({ title: "Selecciona un proveedor", variant: "destructive" });
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: newOrder.supplierId,
          notes: newOrder.notes,
          shipping: parseFloat(newOrder.shipping) || 0,
          items: newItems.filter((i) => i.description.trim()).map((i) => ({
            description: i.description,
            quantity: parseInt(i.quantity) || 1,
            unitCost: parseFloat(i.unitCost) || 0,
          })),
        }),
      });
      if (!res.ok) throw new Error();
      const order = await res.json();
      setOrders((prev) => [order, ...prev]);
      setShowCreate(false);
      setNewOrder({ supplierId: "", notes: "", shipping: "0" });
      setNewItems([{ description: "", quantity: "1", unitCost: "0" }]);
      toast({ title: `Orden ${order.orderNumber} creada` });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Órdenes de Compra"
        subtitle={`${orders.length} orden${orders.length !== 1 ? "es" : ""}`}
      />

      <div className="flex gap-3 mb-4">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-36"><SelectValue placeholder="Estado" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="draft">Borrador</SelectItem>
            <SelectItem value="ordered">Ordenada</SelectItem>
            <SelectItem value="partial">Parcial</SelectItem>
            <SelectItem value="received">Recibida</SelectItem>
            <SelectItem value="cancelled">Cancelada</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setShowCreate(!showCreate)} variant="outline" size="sm">
          <Plus className="h-4 w-4 mr-1" />
          {showCreate ? "Cancelar" : "Nueva orden"}
        </Button>
      </div>

      {showCreate && (
        <Card className="mb-6">
          <CardContent className="pt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Proveedor *</label>
                <Select value={newOrder.supplierId} onValueChange={(v) => setNewOrder({ ...newOrder, supplierId: v })}>
                  <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Envío</label>
                <input type="number" min="0" className="w-full h-9 px-3 text-sm border rounded-md" value={newOrder.shipping} onChange={(e) => setNewOrder({ ...newOrder, shipping: e.target.value })} />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium">Items</label>
              {newItems.map((item, i) => (
                <div key={i} className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  <input className="col-span-3 h-8 px-2 text-sm border rounded" placeholder="Descripción" value={item.description} onChange={(e) => { const copy = [...newItems]; copy[i].description = e.target.value; setNewItems(copy); }} />
                  <input className="h-8 px-2 text-sm border rounded" type="number" min="1" placeholder="Cant" value={item.quantity} onChange={(e) => { const copy = [...newItems]; copy[i].quantity = e.target.value; setNewItems(copy); }} />
                  <input className="col-span-2 h-8 px-2 text-sm border rounded" type="number" min="0" step="0.01" placeholder="Costo unit." value={item.unitCost} onChange={(e) => { const copy = [...newItems]; copy[i].unitCost = e.target.value; setNewItems(copy); }} />
                </div>
              ))}
              <Button variant="ghost" size="sm" onClick={addItem} className="text-xs">+ Agregar item</Button>
            </div>

            <Button onClick={handleCreate} disabled={creating || !newOrder.supplierId} size="sm">
              {creating ? "Creando..." : "Crear orden"}
            </Button>
          </CardContent>
        </Card>
      )}

      {suppliers.length === 0 && !loading && (
        <div className="mb-4 px-4 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-sm">
          Primero <Link href="/suppliers" className="underline font-medium">registra un proveedor</Link> para crear órdenes.
        </div>
      )}

      {loading ? (
        <p className="text-center text-sm text-gray-400 py-8">Cargando...</p>
      ) : orders.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Sin órdenes de compra" description="Crea tu primera orden." />
      ) : (
        <div className="space-y-2">
          {orders.map((order) => {
            const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.draft;
            return (
              <Card key={order.id} className="card-base shadow-none">
                <CardContent className="p-3 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center shrink-0">
                    <Package className="h-5 w-5 text-purple-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{order.orderNumber}</p>
                      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${cfg.color}`}>{cfg.label}</span>
                    </div>
                    <p className="text-xs text-gray-500">
                      {order.supplier.name} · {order._count.items} item{order._count.items !== 1 ? "s" : ""} · {formatPrice(order.total)}
                    </p>
                    <p className="text-xs text-gray-400">{formatDate(order.createdAt)}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
