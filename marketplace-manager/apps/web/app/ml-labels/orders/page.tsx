"use client";

import { useEffect, useState } from "react";

interface MlOrderView {
  id: string;
  mlOrderId: string;
  status: string;
  buyerNickname: string;
  totalAmount: number;
  currencyId: string;
  mlShipmentId: string | null;
  shipmentStatus: string | null;
  trackingNumber: string | null;
  labelAvailable: boolean;
  labelDownloaded: boolean;
  mlDateCreated: string;
  account: { slot: number; name: string; mlNickname: string | null };
  labels: { id: string; status: string }[];
}

export default function MlLabelsOrdersPage() {
  const [orders, setOrders] = useState<MlOrderView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filterAccount, _setFilterAccount] = useState("");
  const [filterShipment, setFilterShipment] = useState("");

  useEffect(() => {
    loadOrders();
  }, [page, filterAccount, filterShipment]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadOrders() {
    setLoading(true);
    const params = new URLSearchParams({ page: page.toString(), limit: "30" });
    if (filterAccount) params.set("accountId", filterAccount);
    if (filterShipment) params.set("shipmentStatus", filterShipment);

    try {
      const res = await fetch(`/api/ml-labels/orders?${params}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders);
        setTotal(data.total);
      }
    } finally {
      setLoading(false);
    }
  }

  const shipmentStatusLabels: Record<string, { label: string; color: string }> = {
    pending: { label: "Pendiente", color: "bg-gray-100 text-gray-700" },
    handling: { label: "Preparando", color: "bg-blue-100 text-blue-700" },
    ready_to_ship: { label: "Listo", color: "bg-amber-100 text-amber-700" },
    shipped: { label: "Enviado", color: "bg-indigo-100 text-indigo-700" },
    delivered: { label: "Entregado", color: "bg-green-100 text-green-700" },
    cancelled: { label: "Cancelado", color: "bg-red-100 text-red-700" },
  };

  const totalPages = Math.ceil(total / 30);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Ventas Mercado Libre</h1>

      {/* Filtros */}
      <div className="flex gap-3 mb-4">
        <select
          value={filterShipment}
          onChange={(e) => { setFilterShipment(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-dm-border rounded bg-dm-surface text-sm"
        >
          <option value="">Todos los estados</option>
          <option value="pending">Pendiente</option>
          <option value="handling">Preparando</option>
          <option value="ready_to_ship">Listo para enviar</option>
          <option value="shipped">Enviado</option>
          <option value="delivered">Entregado</option>
        </select>
      </div>

      {loading ? (
        <p className="text-dm-muted">Cargando...</p>
      ) : orders.length === 0 ? (
        <p className="text-dm-muted">No hay ventas registradas.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-dm-border text-left text-dm-muted">
                  <th className="py-2 px-3">Cuenta</th>
                  <th className="py-2 px-3">Orden</th>
                  <th className="py-2 px-3">Comprador</th>
                  <th className="py-2 px-3">Total</th>
                  <th className="py-2 px-3">Envío</th>
                  <th className="py-2 px-3">Etiqueta</th>
                  <th className="py-2 px-3">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const ss = shipmentStatusLabels[order.shipmentStatus || ""] || {
                    label: order.shipmentStatus || "-",
                    color: "bg-gray-100 text-gray-600",
                  };
                  return (
                    <tr key={order.id} className="border-b border-dm-border hover:bg-dm-surface/50">
                      <td className="py-2 px-3 font-medium">{order.account.name}</td>
                      <td className="py-2 px-3 font-mono text-xs">{order.mlOrderId}</td>
                      <td className="py-2 px-3">{order.buyerNickname}</td>
                      <td className="py-2 px-3">${order.totalAmount.toFixed(2)} {order.currencyId}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${ss.color}`}>
                          {ss.label}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        {order.labelDownloaded ? (
                          <span className="text-green-600 text-xs font-medium">Descargada</span>
                        ) : order.labelAvailable ? (
                          <span className="text-amber-600 text-xs font-medium">Disponible</span>
                        ) : (
                          <span className="text-gray-400 text-xs">No disponible</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-xs text-dm-muted">
                        {new Date(order.mlDateCreated).toLocaleDateString("es-MX")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <span className="text-sm text-dm-muted">{total} ventas</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1 text-sm border border-dm-border rounded disabled:opacity-30"
                >
                  ← Anterior
                </button>
                <span className="px-3 py-1 text-sm">{page} / {totalPages}</span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="px-3 py-1 text-sm border border-dm-border rounded disabled:opacity-30"
                >
                  Siguiente →
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
