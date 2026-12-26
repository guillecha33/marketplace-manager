"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { Plus, Search, Upload, Download, Package, Smartphone, Trash2, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { ProductCardSkeleton } from "@/components/loading-skeleton";
import { PRODUCT_STATUS_LABELS, formatPrice } from "@/lib/utils";

interface Product {
  id: string;
  sku: string;
  title: string;
  price: number;
  salePrice?: number | null;
  category: string;
  status: string;
  condition?: "new" | "used";
  stock: number;
  season: string;
  deletedAt?: string | null;
  images: { url: string; isCover: boolean }[];
  _count?: { listings: number };
}

const PAGE_SIZE = 24;

export default function CatalogPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState(""); // valor del input (inmediato)
  const [search, setSearch] = useState("");             // valor enviado a la API (debounced)
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [season, setSeason] = useState("");
  const [condition, setCondition] = useState("");
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [availableSeasons, setAvailableSeasons] = useState<string[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);

  const fetchProducts = useCallback(async (targetPage = page) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (category && category !== "all") params.set("category", category);
      if (status && status !== "all") params.set("status", status);
      if (season && season !== "all") params.set("season", season);
      if (condition && condition !== "all") params.set("condition", condition);
      if (includeDeleted) params.set("includeDeleted", "true");
      params.set("limit", String(PAGE_SIZE));
      params.set("page", String(targetPage));
      const res = await fetch(`/api/products?${params}`);
      if (!res.ok) throw new Error(`Error al cargar productos: ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data)) {
        setProducts(data);
        setTotal(data.length);
      } else {
        setProducts(data.products ?? []);
        setTotal(data.total ?? 0);
      }
    } catch (err) {
      console.error("Error fetching products:", err);
    } finally {
      setLoading(false);
    }
  }, [search, category, status, season, condition, includeDeleted, page]);

  // Debounce del campo de búsqueda
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Leer filtros iniciales desde URL (ej: /catalog?status=ACTIVE desde el dashboard)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlStatus = params.get("status");
    const urlSeason = params.get("season");
    const urlCategory = params.get("category");
    const urlCondition = params.get("condition");
    if (urlStatus) setStatus(urlStatus);
    if (urlSeason) setSeason(urlSeason);
    if (urlCategory) setCategory(urlCategory);
    if (urlCondition) setCondition(urlCondition);
  }, []);

  // Cargar rol y datos estáticos en mount
  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((data: { role?: string }) => setIsAdmin(data.role === "ADMIN"))
      .catch(() => {});
    fetch("/api/seasons")
      .then((r) => r.json())
      .then((data) => setAvailableSeasons(data.seasons ?? []))
      .catch(() => {});
    fetch("/api/categories")
      .then((r) => r.json())
      .then((data) => setAvailableCategories(data.categories ?? []))
      .catch(() => {});
  }, []);

  // Resetear página al cambiar filtros (excepto cuando solo cambia page)
  const prevFiltersRef = useRef({ search, category, status, season, condition, includeDeleted });
  useEffect(() => {
    const prev = prevFiltersRef.current;
    const filtersChanged =
      prev.search !== search ||
      prev.category !== category ||
      prev.status !== status ||
      prev.season !== season ||
      prev.condition !== condition ||
      prev.includeDeleted !== includeDeleted;
    prevFiltersRef.current = { search, category, status, season, condition, includeDeleted };
    if (filtersChanged && page !== 1) {
      setPage(1); // esto re-triggerea el useEffect de page
    } else {
      fetchProducts(page);
    }
  }, [search, category, status, season, condition, includeDeleted, page, fetchProducts]);

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Catálogo"
        subtitle={loading ? undefined : `${total} producto${total !== 1 ? "s" : ""}`}
        actions={
          <>
            {isAdmin && (
              <Link href="/sync">
                <Button variant="outline" size="sm" className="border-dm-border text-dm-text-muted hover:text-dm-text">
                  <RefreshCw className="h-4 w-4 mr-1.5" />
                  Sincronizar
                </Button>
              </Link>
            )}
            <Link href="/catalog/import">
              <Button variant="outline" size="sm" className="border-dm-border text-dm-text-muted hover:text-dm-text">
                <Upload className="h-4 w-4 mr-1.5" />
                Importar
              </Button>
            </Link>
            <a href="/api/products/export" target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="sm" className="border-dm-border text-dm-text-muted hover:text-dm-text">
                <Download className="h-4 w-4 mr-1.5" />
                Exportar
              </Button>
            </a>
            <Link href="/catalog/quick-add">
              <Button size="sm" className="bg-dm-gold hover:bg-dm-gold-dark text-white border-0 shadow-dm-sm">
                <Smartphone className="h-4 w-4 mr-1.5" />
                Registrar
              </Button>
            </Link>
            <Link href="/catalog/new">
              <Button size="sm" variant="outline" className="border-dm-border">
                <Plus className="h-4 w-4 mr-1.5" />
                Nuevo
              </Button>
            </Link>
          </>
        }
      />

      {/* Filtros */}
      <div className="flex flex-wrap gap-2 mb-5">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
          <Input
            placeholder="Buscar por nombre o SKU…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 input-base h-9"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-36 h-9 border-dm-border text-sm">
            <SelectValue placeholder="Categoría" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            {availableCategories.map((cat) => (
              <SelectItem key={cat} value={cat}>{cat}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-32 h-9 border-dm-border text-sm">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            {Object.entries(PRODUCT_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {availableSeasons.length > 0 && (
          <Select value={season} onValueChange={setSeason}>
            <SelectTrigger className="w-36 h-9 border-dm-border text-sm">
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
        <Select value={condition} onValueChange={setCondition}>
          <SelectTrigger className="w-32 h-9 border-dm-border text-sm">
            <SelectValue placeholder="Condición" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="new">Nuevo</SelectItem>
            <SelectItem value="used">Usado</SelectItem>
          </SelectContent>
        </Select>
        {isAdmin && (
          <button
            onClick={() => setIncludeDeleted((v) => !v)}
            className={`flex items-center gap-1.5 px-3 h-9 rounded-lg text-sm border transition-colors ${
              includeDeleted
                ? "bg-red-50 border-red-300 text-red-700"
                : "border-dm-border text-dm-text-muted hover:text-dm-text"
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {includeDeleted ? "Ocultar eliminados" : "Mostrar eliminados"}
          </button>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      ) : products.length === 0 ? (
        (() => {
          const hasFilters = search || (category && category !== "all") || (status && status !== "all") || (season && season !== "all") || (condition && condition !== "all");
          return hasFilters ? (
            <EmptyState
              icon={Package}
              title="Sin resultados"
              description="No hay productos que coincidan con los filtros actuales."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  className="border-dm-border text-dm-text-muted"
                  onClick={() => {
                    setSearchInput(""); setSearch(""); setCategory(""); setStatus(""); setSeason("");
                  }}
                >
                  Limpiar filtros
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Package}
              title="No hay productos"
              description="Registra tu primer producto para comenzar."
              action={
                <Link href="/catalog/quick-add">
                  <Button size="sm" className="bg-dm-gold hover:bg-dm-gold-dark text-white border-0">
                    <Plus className="h-4 w-4 mr-1.5" />
                    Registrar producto
                  </Button>
                </Link>
              }
            />
          );
        })()
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {products.map((product) => {
            const cover = product.images.find((i) => i.isCover);
            const isDeleted = !!product.deletedAt;
            return (
              <Link key={product.id} href={`/catalog/${product.id}`}>
                <article className={`card-base overflow-hidden hover:shadow-dm-md transition-shadow group cursor-pointer ${isDeleted ? "opacity-60 ring-1 ring-red-300" : ""}`}>
                  <div className="aspect-square bg-dm-bg overflow-hidden relative">
                    {cover ? (
                      <Image
                        src={cover.url}
                        alt={product.title}
                        width={200}
                        height={200}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Package className="h-8 w-8 text-dm-border-strong" />
                      </div>
                    )}
                    {isDeleted && (
                      <div className="absolute inset-0 bg-red-900/20 flex items-center justify-center">
                        <span className="bg-red-600 text-white text-[10px] font-semibold px-2 py-0.5 rounded">
                          ELIMINADO
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="text-[10px] font-mono text-dm-text-muted mb-1 truncate">{product.sku}</p>
                    <p className="text-sm font-medium text-dm-text line-clamp-2 leading-snug mb-2">
                      {product.title}
                    </p>
                    {product.condition === "used" && (
                      <span className="inline-flex mb-2 text-[9px] font-medium bg-amber-50 text-amber-800 px-1.5 py-0.5 rounded-full border border-amber-200">
                        Usado
                      </span>
                    )}
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-price text-sm">
                        {product.price > 0 ? formatPrice(product.price) : <span className="text-dm-text-muted text-xs">Sin precio</span>}
                      </span>
                      <StatusBadge status={product.status} />
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const newStock = Math.max(0, product.stock - 1);
                            fetch(`/api/products/${product.id}/quick-edit`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ stock: newStock }),
                            }).then(() => {
                              setProducts((prev) => prev.map((p) => p.id === product.id ? { ...p, stock: newStock } : p));
                            }).catch(() => {});
                          }}
                          className="w-5 h-5 rounded bg-gray-100 text-gray-600 text-xs flex items-center justify-center active:bg-gray-200"
                        >−</button>
                        <p className="text-[10px] text-dm-text-muted min-w-[2rem] text-center">{product.stock}</p>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const newStock = product.stock + 1;
                            fetch(`/api/products/${product.id}/quick-edit`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ stock: newStock }),
                            }).then(() => {
                              setProducts((prev) => prev.map((p) => p.id === product.id ? { ...p, stock: newStock } : p));
                            }).catch(() => {});
                          }}
                          className="w-5 h-5 rounded bg-gray-100 text-gray-600 text-xs flex items-center justify-center active:bg-gray-200"
                        >+</button>
                      </div>
                      {product.season && product.season !== "General" && (
                        <span className="text-[9px] bg-dm-surface-2 text-dm-gold px-1.5 py-0.5 rounded-full border border-dm-gold/20 truncate max-w-[70px]">
                          {product.season}
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              </Link>
            );
          })}
        </div>
      )}

      {/* Paginación */}
      {!loading && total > PAGE_SIZE && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 rounded-lg border border-dm-border text-sm text-dm-text-muted hover:text-dm-text hover:bg-dm-bg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            ← Anterior
          </button>
          <span className="text-sm text-dm-text-muted px-2">
            Página {page} de {Math.ceil(total / PAGE_SIZE)}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(Math.ceil(total / PAGE_SIZE), p + 1))}
            disabled={page >= Math.ceil(total / PAGE_SIZE)}
            className="px-3 py-1.5 rounded-lg border border-dm-border text-sm text-dm-text-muted hover:text-dm-text hover:bg-dm-bg disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Siguiente →
          </button>
        </div>
      )}
    </div>
  );
}
