"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import { ExternalLink, Package, TrendingUp, Pause, AlertCircle, Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { toast } from "@/hooks/use-toast";
import {
  LISTING_STATUS_LABELS,
  LISTING_STATUS_COLORS,
  formatDate,
  formatPrice,
} from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface Listing {
  id: string;
  status: string;
  fbUrl?: string | null;
  publishedAt?: string | null;
  confirmedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  product: {
    id: string;
    title: string;
    price: number;
    images: { url: string; isCover: boolean }[];
  };
  draft?: { title: string } | null;
}

export default function InventoryPage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [seasonFilter, setSeasonFilter] = useState("");
  const [search, setSearch] = useState("");
  const [availableSeasons, setAvailableSeasons] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const PAGE_SIZE = 20;

  const fetchListings = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
      if (seasonFilter && seasonFilter !== "all") params.set("season", seasonFilter);
      params.set("page", String(page));
      params.set("limit", String(PAGE_SIZE));
      const res = await fetch(`/api/listings?${params}`);
      if (!res.ok) throw new Error("Error al cargar inventario");
      const data = await res.json();
      // Soportar respuesta paginada (envelope) y array plano (backward compat)
      if (Array.isArray(data)) {
        setListings(data);
        setTotal(data.length);
        setTotalPages(1);
      } else {
        setListings(data.listings ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.pages ?? 1);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, seasonFilter, page]);

  useEffect(() => {
    fetch("/api/seasons")
      .then((r) => r.ok ? r.json() : null)
      .then((d: { seasons: string[] } | null) => { if (d) setAvailableSeasons(d.seasons); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchListings();
  }, [fetchListings]);

  const updateStatus = async (id: string, status: string) => {
    try {
      const res = await fetch(`/api/listings/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
      toast({ title: "Estado actualizado", duration: 3000 });
      fetchListings();
    } catch {
      toast({ title: "Error", description: "No se pudo actualizar el estado", variant: "destructive", duration: 3000 });
    }
  };

  const filteredListings = search.trim()
    ? listings.filter((l) => l.product.title.toLowerCase().includes(search.toLowerCase()) ||
        (l.draft?.title ?? "").toLowerCase().includes(search.toLowerCase()))
    : listings;

  const stats = {
    total,
    published: listings.filter((l) => l.status === "PUBLISHED").length,
    sold: listings.filter((l) => l.status === "SOLD").length,
    paused: listings.filter((l) => l.status === "PAUSED").length,
    needsUpdate: listings.filter((l) => l.status === "NEEDS_UPDATE").length,
  };

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Inventario"
        subtitle="Historial y estado de todas las publicaciones"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="border-dm-border text-dm-text-muted active:text-dm-text h-9"
            onClick={() => {
              const p = new URLSearchParams({ format: "csv" });
              if (statusFilter && statusFilter !== "all") p.set("status", statusFilter);
              if (seasonFilter && seasonFilter !== "all") p.set("season", seasonFilter);
              const a = document.createElement("a");
              a.href = `/api/listings?${p}`;
              a.download = "";
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }}
          >
            <Download className="h-4 w-4 mr-1.5" />
            Exportar CSV
          </Button>
        }
      />

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <Card className="card-base shadow-none">
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-dm-success" />
              <div>
                <p className="text-xs text-dm-text-muted">Publicados</p>
                <p className="text-2xl font-bold text-dm-success">{stats.published}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="card-base shadow-none">
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Package className="h-5 w-5 text-dm-gold" />
              <div>
                <p className="text-xs text-dm-text-muted">Vendidos</p>
                <p className="text-2xl font-bold text-dm-gold">{stats.sold}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="card-base shadow-none">
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Pause className="h-5 w-5 text-dm-text-muted" />
              <div>
                <p className="text-xs text-dm-text-muted">Pausados</p>
                <p className="text-2xl font-bold text-dm-text-muted">{stats.paused}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="card-base shadow-none">
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-dm-warning" />
              <div>
                <p className="text-xs text-dm-text-muted">Actualizar</p>
                <p className="text-2xl font-bold text-dm-warning">{stats.needsUpdate}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
          <input
            type="text"
            placeholder="Buscar producto…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 h-9 border border-dm-border rounded-lg bg-dm-surface text-sm text-dm-text placeholder:text-dm-text-muted focus:outline-none focus:ring-1 focus:ring-dm-gold"
          />
        </div>
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-44 border-dm-border h-9 text-sm">
            <SelectValue placeholder="Todos los estados" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los estados</SelectItem>
            {Object.entries(LISTING_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {availableSeasons.length > 0 && (
          <Select value={seasonFilter} onValueChange={(v) => { setSeasonFilter(v); setPage(1); }}>
            <SelectTrigger className="w-36 border-dm-border h-9 text-sm">
              <SelectValue placeholder="Temporada" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {availableSeasons.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Listings */}
      {loading ? (
        <div className="text-center text-dm-text-muted py-8 text-sm">Cargando...</div>
      ) : filteredListings.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No hay publicaciones"
          description="Confirma publicaciones desde el Preparador."
        />
      ) : (
        <>
          {/* Mobile cards (< md) */}
          <div className="md:hidden space-y-3">
            {filteredListings.map((listing) => {
              const coverImg = listing.product.images.find((i) => i.isCover);
              return (
                <Card key={listing.id} className="card-base shadow-none">
                  <CardContent className="p-3">
                    <div className="flex gap-3 items-start">
                      <div className="w-12 h-12 bg-dm-bg rounded-lg overflow-hidden shrink-0 border border-dm-border">
                        {coverImg ? (
                          <Image
                            src={coverImg.url}
                            alt={listing.product.title}
                            width={48}
                            height={48}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Package className="h-4 w-4 text-dm-border-strong" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-dm-text line-clamp-1">
                            {listing.product.title}
                          </p>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
                              LISTING_STATUS_COLORS[listing.status] || "bg-gray-100 text-gray-700"
                            }`}
                          >
                            {LISTING_STATUS_LABELS[listing.status] || listing.status}
                          </span>
                        </div>
                        {listing.draft?.title && (
                          <p className="text-xs text-dm-text-muted line-clamp-1 mt-0.5">
                            {listing.draft.title}
                          </p>
                        )}
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-sm font-bold text-dm-text">
                            {formatPrice(listing.product.price)}
                          </span>
                          <span className="text-xs text-dm-text-muted">
                            {formatDate(listing.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions row */}
                    <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-dm-border">
                      {listing.fbUrl && (
                        <a
                          href={listing.fbUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-dm-gold active:text-dm-gold-dark text-sm font-medium"
                        >
                          <ExternalLink className="h-4 w-4" />
                          Ver en Facebook
                        </a>
                      )}
                      <div className="flex gap-2 ml-auto flex-wrap justify-end">
                        {listing.status === "PUBLISHED" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-9 border-dm-border text-dm-text-muted active:text-dm-text px-3"
                              onClick={() => updateStatus(listing.id, "SOLD")}
                            >
                              Vendido
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-9 border-dm-border text-dm-text-muted active:text-dm-text px-3"
                              onClick={() => updateStatus(listing.id, "PAUSED")}
                            >
                              Pausar
                            </Button>
                          </>
                        )}
                        {listing.status === "PAUSED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-xs h-9 border-dm-border text-dm-text-muted active:text-dm-text px-3"
                            onClick={() => updateStatus(listing.id, "PUBLISHED")}
                          >
                            Reactivar
                          </Button>
                        )}
                        {listing.status !== "NEEDS_UPDATE" && listing.status !== "SOLD" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-xs h-9 border-dm-border text-dm-text-muted active:text-dm-text px-3"
                            onClick={() => updateStatus(listing.id, "NEEDS_UPDATE")}
                          >
                            Actualizar
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Desktop table (>= md) */}
          <div className="hidden md:block">
            <Card className="card-base shadow-none overflow-hidden">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-dm-border hover:bg-dm-bg">
                      <TableHead className="text-dm-text-muted text-xs uppercase tracking-wide">Producto</TableHead>
                      <TableHead className="text-dm-text-muted text-xs uppercase tracking-wide">Título publicación</TableHead>
                      <TableHead className="text-dm-text-muted text-xs uppercase tracking-wide">Precio</TableHead>
                      <TableHead className="text-dm-text-muted text-xs uppercase tracking-wide">Estado</TableHead>
                      <TableHead className="text-dm-text-muted text-xs uppercase tracking-wide">Fecha</TableHead>
                      <TableHead className="text-dm-text-muted text-xs uppercase tracking-wide">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredListings.map((listing) => {
                      const coverImg = listing.product.images.find((i) => i.isCover);
                      return (
                        <TableRow key={listing.id} className="border-dm-border hover:bg-dm-bg">
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 bg-dm-bg rounded-lg overflow-hidden shrink-0 border border-dm-border">
                                {coverImg ? (
                                  <Image
                                    src={coverImg.url}
                                    alt={listing.product.title}
                                    width={32}
                                    height={32}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Package className="h-3 w-3 text-dm-border-strong" />
                                  </div>
                                )}
                              </div>
                              <span className="text-sm font-medium text-dm-text line-clamp-1 max-w-32">
                                {listing.product.title}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm text-dm-text-muted line-clamp-1 max-w-48">
                              {listing.draft?.title || "—"}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm font-medium text-dm-text">
                              {formatPrice(listing.product.price)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                LISTING_STATUS_COLORS[listing.status] ||
                                "bg-gray-100 text-gray-700"
                              }`}
                            >
                              {LISTING_STATUS_LABELS[listing.status] || listing.status}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs text-dm-text-muted">
                              {formatDate(listing.createdAt)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              {listing.fbUrl && (
                                <a
                                  href={listing.fbUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-dm-gold hover:text-dm-gold-dark"
                                >
                                  <ExternalLink className="h-4 w-4" />
                                </a>
                              )}
                              {listing.status === "PUBLISHED" && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-xs h-7 border-dm-border text-dm-text-muted hover:text-dm-text"
                                    onClick={() => updateStatus(listing.id, "SOLD")}
                                  >
                                    Vendido
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="text-xs h-7 border-dm-border text-dm-text-muted hover:text-dm-text"
                                    onClick={() => updateStatus(listing.id, "PAUSED")}
                                  >
                                    Pausar
                                  </Button>
                                </>
                              )}
                              {listing.status === "PAUSED" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-xs h-7 border-dm-border text-dm-text-muted hover:text-dm-text"
                                  onClick={() => updateStatus(listing.id, "PUBLISHED")}
                                >
                                  Reactivar
                                </Button>
                              )}
                              {listing.status !== "NEEDS_UPDATE" && listing.status !== "SOLD" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-xs h-7 border-dm-border text-dm-text-muted hover:text-dm-text"
                                  onClick={() => updateStatus(listing.id, "NEEDS_UPDATE")}
                                >
                                  Actualizar
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Card>
          </div>
          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 px-1">
              <p className="text-xs text-dm-text-muted">
                Página {page} de {totalPages} · {total} publicaciones
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 border-dm-border text-dm-text-muted text-xs"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 border-dm-border text-dm-text-muted text-xs"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
