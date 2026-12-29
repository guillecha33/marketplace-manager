"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { Clock, CheckCircle2, AlertTriangle, XCircle, Package, Trash2, RefreshCw, ExternalLink } from "lucide-react";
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
import { formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface QueueItem {
  id: string;
  platform: string;
  status: string;
  scheduledAt: string | null;
  notes: string;
  lastError: string | null;
  attempts: number;
  resultUrl: string | null;
  createdAt: string;
  product: {
    id: string;
    title: string;
    sku: string;
    price: number;
    images: { url: string }[];
  };
  draft: { id: string; title: string } | null;
  createdBy: { name: string } | null;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  queued: { label: "En cola", color: "bg-blue-100 text-blue-700", icon: Clock },
  ready: { label: "Listo", color: "bg-green-100 text-green-700", icon: CheckCircle2 },
  published: { label: "Publicado", color: "bg-emerald-100 text-emerald-700", icon: CheckCircle2 },
  failed: { label: "Fallido", color: "bg-red-100 text-red-700", icon: AlertTriangle },
  cancelled: { label: "Cancelado", color: "bg-gray-100 text-gray-500", icon: XCircle },
};

const PLATFORM_LABELS: Record<string, string> = {
  facebook: "Facebook",
  mercadolibre: "MercadoLibre",
  web: "Tienda Web",
};

const PLATFORM_COLORS: Record<string, string> = {
  facebook: "bg-blue-50 text-blue-700",
  mercadolibre: "bg-yellow-50 text-yellow-800",
  web: "bg-green-50 text-green-700",
};

export default function PublishQueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterPlatform, setFilterPlatform] = useState("all");

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus !== "all") params.set("status", filterStatus);
      if (filterPlatform !== "all") params.set("platform", filterPlatform);

      const res = await fetch(`/api/publish-queue?${params}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setItems(data.items || []);
      setCounts(data.counts || {});
    } catch {
      toast({ title: "Error", description: "No se pudo cargar la cola", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterPlatform]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const handleCancel = async (id: string) => {
    try {
      const res = await fetch(`/api/publish-queue/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      if (!res.ok) throw new Error();
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, status: "cancelled" } : i)));
      toast({ title: "Cancelado", duration: 2000 });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/publish-queue/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setItems((prev) => prev.filter((i) => i.id !== id));
      toast({ title: "Eliminado", duration: 2000 });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    }
  };

  const handleRetry = async (id: string) => {
    try {
      const res = await fetch(`/api/publish-queue/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "queued" }),
      });
      if (!res.ok) throw new Error();
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, status: "queued" } : i)));
      toast({ title: "Reintentando", duration: 2000 });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    }
  };

  const totalQueued = (counts.queued || 0) + (counts.ready || 0);
  const totalFailed = counts.failed || 0;
  const totalPublished = counts.published || 0;

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Cola de Publicaciones"
        subtitle={`${totalQueued} pendiente${totalQueued !== 1 ? "s" : ""} · ${totalPublished} publicado${totalPublished !== 1 ? "s" : ""} · ${totalFailed} fallido${totalFailed !== 1 ? "s" : ""}`}
      />

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          { label: "En cola", value: counts.queued || 0, color: "text-blue-600" },
          { label: "Listos", value: counts.ready || 0, color: "text-green-600" },
          { label: "Publicados", value: totalPublished, color: "text-emerald-600" },
          { label: "Fallidos", value: totalFailed, color: "text-red-600" },
        ].map(({ label, value, color }) => (
          <Card key={label} className="card-base shadow-none">
            <CardContent className="p-4 text-center">
              <p className={`text-2xl font-bold ${color}`}>{value}</p>
              <p className="text-xs text-dm-text-muted">{label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="queued">En cola</SelectItem>
            <SelectItem value="ready">Listos</SelectItem>
            <SelectItem value="published">Publicados</SelectItem>
            <SelectItem value="failed">Fallidos</SelectItem>
            <SelectItem value="cancelled">Cancelados</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterPlatform} onValueChange={setFilterPlatform}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Plataforma" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="facebook">Facebook</SelectItem>
            <SelectItem value="mercadolibre">MercadoLibre</SelectItem>
            <SelectItem value="web">Tienda Web</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={fetchQueue} className="ml-auto">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {/* Queue items */}
      {loading ? (
        <div className="text-center text-dm-text-muted py-8 text-sm">Cargando...</div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Cola vacía"
          description="Agrega productos a la cola desde el Preparador."
        />
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const statusConfig = STATUS_CONFIG[item.status] || STATUS_CONFIG.queued;
            const cover = item.product.images[0];
            return (
              <Card key={item.id} className="card-base shadow-none">
                <CardContent className="p-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-dm-bg rounded-lg overflow-hidden shrink-0 border border-dm-border">
                      {cover ? (
                        <Image src={cover.url} alt={item.product.title} width={48} height={48} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Package className="h-4 w-4 text-dm-border-strong" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-dm-text truncate">{item.product.title}</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${PLATFORM_COLORS[item.platform] || "bg-gray-100 text-gray-700"}`}>
                          {PLATFORM_LABELS[item.platform] || item.platform}
                        </span>
                        <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${statusConfig.color}`}>
                          {statusConfig.label}
                        </span>
                        <span className="text-xs text-dm-text-muted">{formatDate(item.createdAt)}</span>
                      </div>
                      {item.draft && (
                        <p className="text-xs text-dm-text-muted mt-0.5 truncate">Borrador: {item.draft.title}</p>
                      )}
                      {item.lastError && (
                        <p className="text-xs text-red-500 mt-0.5 truncate">Error: {item.lastError}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(item.status === "queued" || item.status === "ready") && (
                        <Link
                          href={`/publisher?productId=${item.product.id}&platform=${item.platform}`}
                          className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded bg-dm-accent text-white hover:opacity-90"
                          title="Ir a publicar"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Publicar
                        </Link>
                      )}
                      {item.status === "failed" && (
                        <Button size="sm" variant="ghost" onClick={() => handleRetry(item.id)} title="Reintentar">
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {(item.status === "queued" || item.status === "ready") && (
                        <Button size="sm" variant="ghost" onClick={() => handleCancel(item.id)} title="Cancelar">
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {(item.status === "cancelled" || item.status === "published") && (
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(item.id)} title="Eliminar">
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      )}
                    </div>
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
