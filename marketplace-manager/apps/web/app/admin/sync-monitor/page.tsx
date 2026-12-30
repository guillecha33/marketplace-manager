"use client";

import { useEffect, useState, useCallback } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { RefreshCw, CheckCircle, Clock, AlertTriangle, XCircle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

interface SyncEventView {
  id: string;
  productId: string;
  operation: string;
  source: string;
  productVersion: number;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  processedAt: string | null;
  createdAt: string;
  product?: { title: string; disfracesMaryCopyId: number | null };
}

interface SyncStats {
  pending: number;
  processing: number;
  done: number;
  failed: number;
  total: number;
}

const STATUS_CFG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  pending: { label: "Pendiente", color: "bg-amber-100 text-amber-700", icon: Clock },
  processing: { label: "Procesando", color: "bg-blue-100 text-blue-700", icon: RefreshCw },
  done: { label: "Completado", color: "bg-green-100 text-green-700", icon: CheckCircle },
  failed: { label: "Fallido", color: "bg-red-100 text-red-700", icon: XCircle },
};

export default function SyncMonitorPage() {
  const [events, setEvents] = useState<SyncEventView[]>([]);
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/sync-monitor");
      if (res.ok) {
        const data = await res.json();
        setEvents(data.events);
        setStats(data.stats);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleRetry(eventId: string) {
    setRetrying(eventId);
    try {
      await fetch(`/api/admin/sync-monitor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry", eventId }),
      });
      await loadData();
    } finally {
      setRetrying(null);
    }
  }

  async function handleProcessNow() {
    setRetrying("all");
    try {
      await fetch(`/api/admin/sync-monitor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "process" }),
      });
      await loadData();
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="page-padding max-w-screen-lg mx-auto space-y-6">
      <PageHeader
        title="Monitor de sincronización"
        subtitle="Estado de eventos Manager ↔ Tienda"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4 mr-1.5", loading && "animate-spin")} />
              Actualizar
            </Button>
            <Button size="sm" onClick={handleProcessNow} disabled={retrying === "all"} className="bg-dm-gold hover:bg-dm-gold-dark text-white">
              {retrying === "all" ? "Procesando..." : "Procesar ahora"}
            </Button>
          </div>
        }
      />

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="Total" value={stats.total} />
          <StatCard label="Pendientes" value={stats.pending} color="text-amber-600" />
          <StatCard label="Procesando" value={stats.processing} color="text-blue-600" />
          <StatCard label="Completados" value={stats.done} color="text-green-600" />
          <StatCard label="Fallidos" value={stats.failed} color="text-red-600" />
        </div>
      )}

      {/* Tabla de eventos */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Eventos recientes</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <p className="p-6 text-dm-text-muted text-center">Cargando...</p>
          ) : events.length === 0 ? (
            <p className="p-6 text-dm-text-muted text-center">Sin eventos de sincronización</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="hidden sm:table-cell">Operación</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="hidden md:table-cell">Intentos</TableHead>
                  <TableHead className="hidden md:table-cell">Fecha</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.map((event) => {
                  const cfg = STATUS_CFG[event.status] || STATUS_CFG.pending;
                  return (
                    <TableRow key={event.id}>
                      <TableCell>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{event.product?.title || event.productId}</p>
                          {event.lastError && event.status === "failed" && (
                            <p className="text-xs text-red-500 truncate max-w-[200px]">{event.lastError}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <span className="text-xs font-mono">{event.operation}</span>
                      </TableCell>
                      <TableCell>
                        <span className={cn("px-2 py-0.5 rounded text-xs font-medium", cfg.color)}>
                          {cfg.label}
                        </span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-dm-text-muted">
                        {event.attempts}/{event.maxAttempts}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-dm-text-muted">
                        {new Date(event.createdAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </TableCell>
                      <TableCell className="text-right">
                        {event.status === "failed" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleRetry(event.id)}
                            disabled={retrying === event.id}
                            title="Reintentar"
                          >
                            <RotateCcw className={cn("h-3.5 w-3.5", retrying === event.id && "animate-spin")} />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="card-base p-4 text-center">
      <p className={cn("text-2xl font-bold", color || "text-dm-text")}>{value}</p>
      <p className="text-xs text-dm-text-muted">{label}</p>
    </div>
  );
}
