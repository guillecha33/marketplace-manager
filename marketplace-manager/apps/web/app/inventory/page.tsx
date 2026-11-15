"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import { ExternalLink, Package, TrendingUp, Pause, AlertCircle, Download } from "lucide-react";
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

  const fetchListings = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
      const res = await fetch(`/api/listings?${params}`);
      const data = await res.json();
      setListings(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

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
      toast({ title: "Estado actualizado" });
      fetchListings();
    } catch {
      toast({ title: "Error", description: "No se pudo actualizar el estado", variant: "destructive" });
    }
  };

  // Summary stats
  const stats = {
    total: listings.length,
    published: listings.filter((l) => l.status === "PUBLISHED").length,
    sold: listings.filter((l) => l.status === "SOLD").length,
    paused: listings.filter((l) => l.status === "PAUSED").length,
    needsUpdate: listings.filter((l) => l.status === "NEEDS_UPDATE").length,
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Inventario</h1>
          <p className="text-gray-500 text-sm mt-1">
            Historial y estado de todas las publicaciones
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const a = document.createElement("a");
            a.href = "/api/listings?format=csv";
            a.download = "";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          }}
        >
          <Download className="h-4 w-4 mr-2" />
          Exportar CSV
        </Button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-green-600" />
              <div>
                <p className="text-xs text-gray-500">Publicados</p>
                <p className="text-2xl font-bold text-green-700">{stats.published}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Package className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-xs text-gray-500">Vendidos</p>
                <p className="text-2xl font-bold text-blue-700">{stats.sold}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <Pause className="h-5 w-5 text-gray-500" />
              <div>
                <p className="text-xs text-gray-500">Pausados</p>
                <p className="text-2xl font-bold text-gray-600">{stats.paused}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-orange-500" />
              <div>
                <p className="text-xs text-gray-500">Actualizar</p>
                <p className="text-2xl font-bold text-orange-600">{stats.needsUpdate}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44">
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
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center text-gray-400 py-8">Cargando...</div>
      ) : listings.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-gray-400 border-2 border-dashed rounded-lg">
          <Package className="h-12 w-12 mb-3 opacity-30" />
          <p>No hay publicaciones</p>
        </div>
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead>Título publicación</TableHead>
                <TableHead>Precio</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listings.map((listing) => {
                const coverImg = listing.product.images.find((i) => i.isCover);
                return (
                  <TableRow key={listing.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 bg-gray-100 rounded overflow-hidden shrink-0">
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
                              <Package className="h-3 w-3 text-gray-300" />
                            </div>
                          )}
                        </div>
                        <span className="text-sm font-medium line-clamp-1 max-w-32">
                          {listing.product.title}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-gray-600 line-clamp-1 max-w-48">
                        {listing.draft?.title || "—"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm font-medium">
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
                      <span className="text-xs text-gray-400">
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
                            className="text-blue-500 hover:text-blue-700"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                        {listing.status === "PUBLISHED" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7"
                              onClick={() => updateStatus(listing.id, "SOLD")}
                            >
                              Vendido
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7"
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
                            className="text-xs h-7"
                            onClick={() => updateStatus(listing.id, "PUBLISHED")}
                          >
                            Reactivar
                          </Button>
                        )}
                        {listing.status !== "NEEDS_UPDATE" && listing.status !== "SOLD" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-xs h-7"
                            onClick={() => updateStatus(listing.id, "NEEDS_UPDATE")}
                          >
                            ⚠ Actualizar
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
