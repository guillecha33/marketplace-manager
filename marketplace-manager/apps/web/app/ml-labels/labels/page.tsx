"use client";

import { useEffect, useState } from "react";
import { Download, Eye, Printer } from "lucide-react";

interface LabelView {
  id: string;
  mlShipmentId: string;
  format: string;
  status: string;
  originalSizeBytes: number | null;
  downloadedAt: string;
  account: { slot: number; name: string };
  order: { mlOrderId: string; buyerNickname: string; totalAmount: number; itemsSummary: string } | null;
}

export default function MlLabelsLabelsPage() {
  const [labels, setLabels] = useState<LabelView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadLabels();
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadLabels() {
    setLoading(true);
    try {
      const res = await fetch(`/api/ml-labels/labels?page=${page}&limit=30`);
      if (res.ok) {
        const data = await res.json();
        setLabels(data.labels);
        setTotal(data.total);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handlePrint(labelId: string) {
    const res = await fetch("/api/ml-labels/print-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ labelId }),
    });
    if (res.ok) {
      alert("Trabajo de impresión creado");
    }
  }

  const totalPages = Math.ceil(total / 30);

  const statusColors: Record<string, string> = {
    downloaded: "bg-blue-100 text-blue-700",
    prepared: "bg-amber-100 text-amber-700",
    queued: "bg-indigo-100 text-indigo-700",
    printed: "bg-green-100 text-green-700",
    error: "bg-red-100 text-red-700",
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Etiquetas</h1>

      {loading ? (
        <p className="text-dm-muted">Cargando...</p>
      ) : labels.length === 0 ? (
        <p className="text-dm-muted">No hay etiquetas descargadas.</p>
      ) : (
        <>
          <div className="grid gap-3">
            {labels.map((label) => {
              let items: { title: string }[] = [];
              try { items = JSON.parse(label.order?.itemsSummary || "[]"); } catch { /* */ }

              return (
                <div
                  key={label.id}
                  className="p-4 bg-dm-surface rounded-lg border border-dm-border flex items-center justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">{label.account.name}</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColors[label.status] || "bg-gray-100"}`}>
                        {label.status}
                      </span>
                    </div>
                    <div className="text-sm text-dm-muted">
                      Envío: {label.mlShipmentId}
                      {label.order && ` — ${label.order.buyerNickname}`}
                    </div>
                    {items[0] && (
                      <div className="text-xs text-dm-muted mt-1 truncate max-w-md">
                        {items.map((i) => i.title).join(", ")}
                      </div>
                    )}
                    <div className="text-xs text-dm-muted mt-1">
                      {new Date(label.downloadedAt).toLocaleString("es-MX")}
                      {label.originalSizeBytes && ` — ${(label.originalSizeBytes / 1024).toFixed(0)} KB`}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/ml-labels/labels/${label.id}?download=original`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 text-dm-muted hover:text-dm-accent"
                      title="Ver PDF"
                    >
                      <Eye className="h-4 w-4" />
                    </a>
                    <a
                      href={`/api/ml-labels/labels/${label.id}?download=original`}
                      download
                      className="p-2 text-dm-muted hover:text-dm-accent"
                      title="Descargar"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                    <button
                      onClick={() => handlePrint(label.id)}
                      className="p-2 text-dm-muted hover:text-dm-accent"
                      title="Enviar a imprimir"
                    >
                      <Printer className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <span className="text-sm text-dm-muted">{total} etiquetas</span>
              <div className="flex gap-2">
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1 text-sm border border-dm-border rounded disabled:opacity-30">← Anterior</button>
                <span className="px-3 py-1 text-sm">{page} / {totalPages}</span>
                <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="px-3 py-1 text-sm border border-dm-border rounded disabled:opacity-30">Siguiente →</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
