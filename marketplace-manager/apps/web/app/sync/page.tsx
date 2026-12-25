"use client";

import { useEffect, useState, useCallback } from "react";
import {
  RefreshCw,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  AlertCircle,
  Clock,
  Link2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

interface SyncStatusData {
  pending: number;
  failed: number;
  done: number;
  sync: {
    lastPullAt: string | null;
    lastPushAt: string | null;
    totalSynced: number;
    pendingSync: number;
    recentErrors: number;
    totalLogs: number;
  };
}

interface SyncLog {
  id: string;
  direction: string;
  operation: string;
  productId: string | null;
  storeId: number | null;
  details: string;
  createdAt: string;
}

interface PullResult {
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  conflicts: { storeId: number; name: string; reason: string }[];
}

interface PushResult {
  pushed?: number;
  errors?: number;
  success?: boolean;
  error?: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Nunca";
  const d = new Date(iso);
  return d.toLocaleString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DirectionBadge({ direction }: { direction: string }) {
  const isImport = direction === "store_to_manager";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium",
        isImport
          ? "bg-blue-100 text-blue-700"
          : "bg-purple-100 text-purple-700"
      )}
    >
      {isImport ? (
        <>
          <ArrowDownToLine className="h-3 w-3" /> Tienda &rarr; Manager
        </>
      ) : (
        <>
          <ArrowUpFromLine className="h-3 w-3" /> Manager &rarr; Tienda
        </>
      )}
    </span>
  );
}

function OperationBadge({ operation }: { operation: string }) {
  const styles: Record<string, string> = {
    create: "bg-green-100 text-green-700",
    update: "bg-yellow-100 text-yellow-700",
    skip: "bg-gray-100 text-gray-500",
    error: "bg-red-100 text-red-700",
    conflict: "bg-orange-100 text-orange-700",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium",
        styles[operation] ?? "bg-gray-100 text-gray-600"
      )}
    >
      {operation}
    </span>
  );
}

export default function SyncPage() {
  const [status, setStatus] = useState<SyncStatusData | null>(null);
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotalPages, setLogsTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [pulling, setPulling] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pullResult, setPullResult] = useState<PullResult | null>(null);
  const [pushResult, setPushResult] = useState<PushResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/status");
      if (res.ok) setStatus(await res.json());
    } catch {
      /* silencio */
    }
  }, []);

  const fetchLogs = useCallback(async (page = 1) => {
    try {
      const res = await fetch(`/api/sync/logs?page=${page}&pageSize=20`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs);
        setLogsTotalPages(data.totalPages);
        setLogsPage(data.page);
      }
    } catch {
      /* silencio */
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchStatus(), fetchLogs(logsPage)]);
    setLoading(false);
  }, [fetchStatus, fetchLogs, logsPage]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 30_000);
    return () => clearInterval(interval);
  }, [refresh]);

  const handlePull = async () => {
    setPulling(true);
    setPullResult(null);
    setPushResult(null);
    setError(null);
    try {
      const res = await fetch("/api/sync/pull", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? `Error HTTP ${res.status}`);
        return;
      }
      const data = await res.json();
      setPullResult(data);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red");
    } finally {
      setPulling(false);
    }
  };

  const handlePush = async () => {
    setPushing(true);
    setPullResult(null);
    setPushResult(null);
    setError(null);
    try {
      const res = await fetch("/api/sync/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? `Error HTTP ${res.status}`);
        return;
      }
      const data = await res.json();
      setPushResult(data);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red");
    } finally {
      setPushing(false);
    }
  };

  const syncData = status?.sync;

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6">
      <PageHeader
        title="Sincronizacion"
        subtitle="Disfraces Mary ↔ Manager"
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw
              className={cn("h-4 w-4 mr-1", loading && "animate-spin")}
            />
            Actualizar
          </Button>
        }
      />

      {/* Status cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <StatusCard
          label="Sincronizados"
          value={syncData?.totalSynced ?? 0}
          icon={<Link2 className="h-4 w-4 text-green-600" />}
        />
        <StatusCard
          label="Pendientes"
          value={syncData?.pendingSync ?? 0}
          icon={<Clock className="h-4 w-4 text-yellow-600" />}
        />
        <StatusCard
          label="Errores (24h)"
          value={syncData?.recentErrors ?? 0}
          icon={<AlertCircle className="h-4 w-4 text-red-600" />}
        />
        <StatusCard
          label="Total logs"
          value={syncData?.totalLogs ?? 0}
          icon={<CheckCircle2 className="h-4 w-4 text-blue-600" />}
        />
      </div>

      {/* Last sync times */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
        <div className="bg-dm-surface rounded-lg border border-dm-border p-4">
          <p className="text-xs text-dm-text-muted mb-1">Ultima importacion (Pull)</p>
          <p className="text-sm font-medium text-dm-text">
            {formatDate(syncData?.lastPullAt ?? null)}
          </p>
        </div>
        <div className="bg-dm-surface rounded-lg border border-dm-border p-4">
          <p className="text-xs text-dm-text-muted mb-1">Ultima exportacion (Push)</p>
          <p className="text-sm font-medium text-dm-text">
            {formatDate(syncData?.lastPushAt ?? null)}
          </p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap gap-3 mb-6">
        <Button
          onClick={handlePull}
          disabled={pulling || pushing}
          className="bg-dm-gold hover:bg-dm-gold-dark text-white"
        >
          {pulling ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <ArrowDownToLine className="h-4 w-4 mr-2" />
          )}
          Importar de Tienda
        </Button>
        <Button
          variant="outline"
          onClick={handlePush}
          disabled={pulling || pushing}
        >
          {pushing ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <ArrowUpFromLine className="h-4 w-4 mr-2" />
          )}
          Exportar a Tienda ({syncData?.pendingSync ?? 0} pendientes)
        </Button>
      </div>

      {/* Results */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
          <p className="text-sm text-red-700 font-medium">Error</p>
          <p className="text-sm text-red-600 mt-1">{error}</p>
        </div>
      )}

      {pullResult && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
          <p className="text-sm text-green-700 font-medium">Importacion completada</p>
          <div className="flex flex-wrap gap-4 mt-2 text-sm text-green-600">
            <span>Creados: {pullResult.created}</span>
            <span>Actualizados: {pullResult.updated}</span>
            <span>Sin cambios: {pullResult.skipped}</span>
            {pullResult.errors > 0 && (
              <span className="text-red-600">Errores: {pullResult.errors}</span>
            )}
          </div>
          {pullResult.conflicts.length > 0 && (
            <div className="mt-2 text-xs text-red-600">
              {pullResult.conflicts.map((c, i) => (
                <p key={i}>
                  #{c.storeId} {c.name}: {c.reason}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {pushResult && (
        <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-6">
          <p className="text-sm text-purple-700 font-medium">Exportacion completada</p>
          <div className="flex flex-wrap gap-4 mt-2 text-sm text-purple-600">
            {"pushed" in pushResult && <span>Enviados: {pushResult.pushed}</span>}
            {"errors" in pushResult && pushResult.errors! > 0 && (
              <span className="text-red-600">Errores: {pushResult.errors}</span>
            )}
          </div>
        </div>
      )}

      {/* SyncQueue status (legacy) */}
      {status && (status.pending > 0 || status.failed > 0) && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
          <p className="text-sm text-yellow-700 font-medium">Cola de sincronizacion (legacy)</p>
          <div className="flex flex-wrap gap-4 mt-2 text-sm text-yellow-600">
            <span>Pendientes: {status.pending}</span>
            <span>Fallidos: {status.failed}</span>
            <span>Completados: {status.done}</span>
          </div>
        </div>
      )}

      {/* Sync log table */}
      <div className="bg-dm-surface rounded-lg border border-dm-border overflow-hidden">
        <div className="px-4 py-3 border-b border-dm-border">
          <h2 className="text-sm font-semibold text-dm-text">
            Historial de sincronizacion
          </h2>
        </div>

        {logs.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-dm-text-muted">
            No hay registros de sincronizacion aun.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-dm-border bg-dm-bg">
                  <th className="text-left px-4 py-2 font-medium text-dm-text-muted">
                    Fecha
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-dm-text-muted">
                    Direccion
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-dm-text-muted">
                    Operacion
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-dm-text-muted">
                    Producto
                  </th>
                  <th className="text-left px-4 py-2 font-medium text-dm-text-muted">
                    Detalles
                  </th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-dm-border last:border-b-0 hover:bg-dm-bg/50"
                  >
                    <td className="px-4 py-2 whitespace-nowrap text-dm-text-muted text-xs">
                      {formatDate(log.createdAt)}
                    </td>
                    <td className="px-4 py-2">
                      <DirectionBadge direction={log.direction} />
                    </td>
                    <td className="px-4 py-2">
                      <OperationBadge operation={log.operation} />
                    </td>
                    <td className="px-4 py-2 text-dm-text text-xs">
                      {log.storeId && (
                        <span className="text-dm-text-muted">
                          #{log.storeId}
                        </span>
                      )}
                      {log.productId && (
                        <span className="ml-1 text-dm-text-muted">
                          {log.productId.slice(0, 8)}...
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-xs text-dm-text-muted max-w-xs truncate">
                      {log.details || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {logsTotalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-dm-border">
            <p className="text-xs text-dm-text-muted">
              Pagina {logsPage} de {logsTotalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={logsPage <= 1}
                onClick={() => fetchLogs(logsPage - 1)}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={logsPage >= logsTotalPages}
                onClick={() => fetchLogs(logsPage + 1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-dm-surface rounded-lg border border-dm-border p-4">
      <div className="flex items-center gap-2 mb-1">
        {icon}
        <p className="text-xs text-dm-text-muted">{label}</p>
      </div>
      <p className="text-2xl font-semibold text-dm-text">{value}</p>
    </div>
  );
}
