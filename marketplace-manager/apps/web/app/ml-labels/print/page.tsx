"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Printer, RotateCcw, XCircle } from "lucide-react";

interface PrintJobView {
  id: string;
  status: string;
  priority: number;
  printerName: string | null;
  printedAt: string | null;
  errorMessage: string | null;
  errorCode: string | null;
  attempts: number;
  maxAttempts: number;
  isReprint: boolean;
  createdAt: string;
  account: { slot: number; name: string };
  label: {
    mlShipmentId: string;
    order: { mlOrderId: string; buyerNickname: string } | null;
  } | null;
  agent: { name: string; status: string } | null;
}

export default function MlLabelsPrintPage() {
  const [jobs, setJobs] = useState<PrintJobView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("");

  useEffect(() => {
    loadJobs();
  }, [page, filterStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadJobs() {
    setLoading(true);
    const params = new URLSearchParams({ page: page.toString(), limit: "30" });
    if (filterStatus) params.set("status", filterStatus);

    try {
      const res = await fetch(`/api/ml-labels/print-jobs?${params}`);
      if (res.ok) {
        const data = await res.json();
        setJobs(data.jobs);
        setTotal(data.total);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleCancel(jobId: string) {
    await fetch(`/api/ml-labels/print-jobs/${jobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    loadJobs();
  }

  async function handleReprint(jobId: string) {
    await fetch(`/api/ml-labels/print-jobs/${jobId}/reprint`, { method: "POST" });
    loadJobs();
  }

  const statusColors: Record<string, string> = {
    pending: "bg-amber-100 text-amber-700",
    claimed: "bg-blue-100 text-blue-700",
    downloading: "bg-blue-100 text-blue-700",
    processing: "bg-indigo-100 text-indigo-700",
    spooled: "bg-indigo-100 text-indigo-700",
    printed: "bg-green-100 text-green-700",
    error: "bg-red-100 text-red-700",
    cancelled: "bg-gray-100 text-gray-500",
  };

  const totalPages = Math.ceil(total / 30);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Cola de impresión</h1>
        <button
          onClick={loadJobs}
          className="flex items-center gap-1 px-3 py-1.5 text-sm border border-dm-border rounded hover:bg-dm-surface"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Actualizar
        </button>
      </div>

      <p className="text-xs text-amber-600 bg-amber-50 p-2 rounded mb-4">
        Nota: el estado &quot;impreso&quot; indica que el spooler de Windows aceptó el trabajo.
        No garantiza que el papel haya salido físicamente de la impresora.
      </p>

      <div className="flex gap-3 mb-4">
        <select
          value={filterStatus}
          onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
          className="px-3 py-2 border border-dm-border rounded bg-dm-surface text-sm"
        >
          <option value="">Todos los estados</option>
          <option value="pending">Pendiente</option>
          <option value="claimed">Reclamado</option>
          <option value="printed">Impreso</option>
          <option value="error">Error</option>
          <option value="cancelled">Cancelado</option>
        </select>
      </div>

      {loading ? (
        <p className="text-dm-muted">Cargando...</p>
      ) : jobs.length === 0 ? (
        <p className="text-dm-muted">No hay trabajos de impresión.</p>
      ) : (
        <>
          <div className="space-y-3">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="p-4 bg-dm-surface rounded-lg border border-dm-border flex items-center justify-between"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium">{job.account.name}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColors[job.status] || "bg-gray-100"}`}>
                      {job.status}
                    </span>
                    {job.isReprint && (
                      <span className="px-2 py-0.5 rounded text-xs bg-purple-100 text-purple-700">Reimpresión</span>
                    )}
                  </div>
                  <div className="text-sm text-dm-muted">
                    Envío: {job.label?.mlShipmentId || "-"}
                    {job.label?.order && ` — ${job.label.order.buyerNickname}`}
                  </div>
                  {job.errorMessage && (
                    <div className="text-xs text-red-500 mt-1">{job.errorMessage}</div>
                  )}
                  <div className="text-xs text-dm-muted mt-1">
                    {new Date(job.createdAt).toLocaleString("es-MX")}
                    {job.agent && ` — Agente: ${job.agent.name}`}
                    {job.attempts > 0 && ` — Intento ${job.attempts}/${job.maxAttempts}`}
                  </div>
                </div>

                <div className="flex gap-2">
                  {job.status === "printed" && (
                    <button
                      onClick={() => handleReprint(job.id)}
                      className="p-2 text-dm-muted hover:text-dm-accent"
                      title="Reimprimir"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                  {(job.status === "pending" || job.status === "error") && (
                    <button
                      onClick={() => handleCancel(job.id)}
                      className="p-2 text-dm-muted hover:text-red-500"
                      title="Cancelar"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <span className="text-sm text-dm-muted">{total} trabajos</span>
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
