"use client";

import { useEffect, useState, useMemo } from "react";
import { ChevronUp, ChevronDown, ChevronsUpDown, Printer } from "lucide-react";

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

type SortKey = "account" | "mlOrderId" | "buyerNickname" | "totalAmount" | "shipmentStatus" | "label" | "mlDateCreated";
type SortDir = "asc" | "desc";

export default function MlLabelsOrdersPage() {
  const [orders, setOrders] = useState<MlOrderView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filterShipment, setFilterShipment] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("mlDateCreated");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadOrders();
  }, [page, filterShipment]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadOrders() {
    setLoading(true);
    const params = new URLSearchParams({ page: page.toString(), limit: "100" });
    if (filterShipment) params.set("shipmentStatus", filterShipment);

    try {
      const res = await fetch(`/api/ml-labels/orders?${params}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders);
        setTotal(data.total);
        setSelected(new Set());
      }
    } finally {
      setLoading(false);
    }
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function getLabelSortValue(order: MlOrderView): number {
    if (order.labelDownloaded) return 2;
    if (order.labelAvailable) return 1;
    return 0;
  }

  const sortedOrders = useMemo(() => {
    const sorted = [...orders];
    sorted.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "account":
          cmp = a.account.name.localeCompare(b.account.name);
          break;
        case "mlOrderId":
          cmp = a.mlOrderId.localeCompare(b.mlOrderId);
          break;
        case "buyerNickname":
          cmp = a.buyerNickname.localeCompare(b.buyerNickname);
          break;
        case "totalAmount":
          cmp = a.totalAmount - b.totalAmount;
          break;
        case "shipmentStatus":
          cmp = (a.shipmentStatus || "").localeCompare(b.shipmentStatus || "");
          break;
        case "label":
          cmp = getLabelSortValue(a) - getLabelSortValue(b);
          break;
        case "mlDateCreated":
          cmp = new Date(a.mlDateCreated).getTime() - new Date(b.mlDateCreated).getTime();
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [orders, sortKey, sortDir]);

  const shipmentStatusLabels: Record<string, { label: string; color: string }> = {
    pending: { label: "Pendiente", color: "bg-gray-100 text-gray-700" },
    handling: { label: "Preparando", color: "bg-blue-100 text-blue-700" },
    ready_to_ship: { label: "Listo", color: "bg-amber-100 text-amber-700" },
    shipped: { label: "Enviado", color: "bg-indigo-100 text-indigo-700" },
    delivered: { label: "Entregado", color: "bg-green-100 text-green-700" },
    cancelled: { label: "Cancelado", color: "bg-red-100 text-red-700" },
  };

  const totalPages = Math.ceil(total / 100);

  // Orders with downloaded labels that can be printed
  const printableOrders = orders.filter((o) => o.labelDownloaded && o.labels.length > 0);

  // Selected orders that have labels
  const selectedPrintable = printableOrders.filter((o) => selected.has(o.id));

  function toggleSelect(orderId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedPrintable.length === printableOrders.length) {
      // Deselect all printable
      setSelected((prev) => {
        const next = new Set(prev);
        for (const o of printableOrders) next.delete(o.id);
        return next;
      });
    } else {
      // Select all printable
      setSelected((prev) => {
        const next = new Set(prev);
        for (const o of printableOrders) next.add(o.id);
        return next;
      });
    }
  }

  function handlePrintLabels() {
    const labelIds = selectedPrintable.flatMap((o) => o.labels.map((l) => l.id));
    if (labelIds.length === 0) return;
    const url = `/api/ml-labels/print?ids=${labelIds.join(",")}`;
    window.open(url, "_blank");
  }

  const allPrintableSelected = printableOrders.length > 0 && selectedPrintable.length === printableOrders.length;
  const somePrintableSelected = selectedPrintable.length > 0 && selectedPrintable.length < printableOrders.length;

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-xl sm:text-2xl font-bold">Ventas Mercado Libre</h1>
        <div className="flex items-center gap-3">
          {selectedPrintable.length > 0 && (
            <button
              onClick={handlePrintLabels}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-dm-gold hover:bg-dm-gold-dark text-white shadow-dm-sm transition-colors"
            >
              <Printer className="h-4 w-4" />
              Imprimir etiquetas ({selectedPrintable.length})
            </button>
          )}
          <span className="text-sm text-dm-muted">{total} ventas</span>
        </div>
      </div>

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
                <tr className="border-b-2 border-dm-border text-left">
                  <th className="py-2.5 px-3 w-10">
                    {printableOrders.length > 0 && (
                      <input
                        type="checkbox"
                        checked={allPrintableSelected}
                        ref={(el) => { if (el) el.indeterminate = somePrintableSelected; }}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-dm-border text-dm-gold focus:ring-dm-gold cursor-pointer"
                        title="Seleccionar todas las etiquetas"
                      />
                    )}
                  </th>
                  <SortHeader label="Cuenta" sortKey="account" current={sortKey} dir={sortDir} onClick={handleSort} />
                  <SortHeader label="Orden" sortKey="mlOrderId" current={sortKey} dir={sortDir} onClick={handleSort} />
                  <SortHeader label="Comprador" sortKey="buyerNickname" current={sortKey} dir={sortDir} onClick={handleSort} />
                  <SortHeader label="Total" sortKey="totalAmount" current={sortKey} dir={sortDir} onClick={handleSort} />
                  <SortHeader label="Envío" sortKey="shipmentStatus" current={sortKey} dir={sortDir} onClick={handleSort} />
                  <SortHeader label="Etiqueta" sortKey="label" current={sortKey} dir={sortDir} onClick={handleSort} />
                  <SortHeader label="Fecha" sortKey="mlDateCreated" current={sortKey} dir={sortDir} onClick={handleSort} />
                </tr>
              </thead>
              <tbody>
                {sortedOrders.map((order) => {
                  const ss = shipmentStatusLabels[order.shipmentStatus || ""] || {
                    label: order.shipmentStatus || "-",
                    color: "bg-gray-100 text-gray-600",
                  };
                  const canSelect = order.labelDownloaded && order.labels.length > 0;
                  const isSelected = selected.has(order.id);
                  return (
                    <tr
                      key={order.id}
                      className={`border-b border-dm-border hover:bg-dm-surface/50 ${isSelected ? "bg-dm-gold/5" : ""}`}
                    >
                      <td className="py-2.5 px-3">
                        {canSelect ? (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(order.id)}
                            className="h-4 w-4 rounded border-dm-border text-dm-gold focus:ring-dm-gold cursor-pointer"
                          />
                        ) : (
                          <span className="block w-4" />
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{order.account.name}</td>
                      <td className="py-2.5 px-3 font-mono text-xs">{order.mlOrderId}</td>
                      <td className="py-2.5 px-3">{order.buyerNickname}</td>
                      <td className="py-2.5 px-3 font-medium">${order.totalAmount.toFixed(2)}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${ss.color}`}>
                          {ss.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        {order.labelDownloaded ? (
                          <span className="text-green-600 text-xs font-medium">Descargada</span>
                        ) : order.labelAvailable ? (
                          <span className="text-amber-600 text-xs font-medium">Disponible</span>
                        ) : (
                          <span className="text-gray-400 text-xs">No disponible</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-dm-muted">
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
              <span className="text-sm text-dm-muted">Página {page} de {totalPages}</span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1 text-sm border border-dm-border rounded disabled:opacity-30"
                >
                  ← Anterior
                </button>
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

function SortHeader({
  label,
  sortKey,
  current,
  dir,
  onClick,
}: {
  label: string;
  sortKey: SortKey;
  current: SortKey;
  dir: SortDir;
  onClick: (key: SortKey) => void;
}) {
  const isActive = current === sortKey;
  return (
    <th
      className="py-2.5 px-3 cursor-pointer select-none hover:text-dm-accent transition-colors text-dm-muted font-semibold"
      onClick={() => onClick(sortKey)}
    >
      <div className="flex items-center gap-1">
        {label}
        {isActive ? (
          dir === "asc" ? (
            <ChevronUp className="h-3.5 w-3.5 text-dm-accent" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-dm-accent" />
          )
        ) : (
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-30" />
        )}
      </div>
    </th>
  );
}
