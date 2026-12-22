"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { Plus, Search, Upload, Package, Smartphone } from "lucide-react";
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
  stock: number;
  season: string;
  images: { url: string; isCover: boolean }[];
  _count?: { listings: number };
}

export default function CatalogPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [season, setSeason] = useState("");
  const [availableSeasons, setAvailableSeasons] = useState<string[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (category && category !== "all") params.set("category", category);
      if (status && status !== "all") params.set("status", status);
      if (season && season !== "all") params.set("season", season);
      const res = await fetch(`/api/products?${params}`);
      setProducts(await res.json());
    } catch (err) {
      console.error("Error fetching products:", err);
    } finally {
      setLoading(false);
    }
  }, [search, category, status, season]);

  // Cargar categorías y temporadas disponibles una sola vez (independientes del filtro activo)
  useEffect(() => {
    fetch("/api/seasons")
      .then((r) => r.json())
      .then((data) => setAvailableSeasons(data.seasons ?? []))
      .catch(() => {});
    fetch("/api/categories")
      .then((r) => r.json())
      .then((data) => setAvailableCategories(data.categories ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Catálogo"
        subtitle={loading ? undefined : `${products.length} producto${products.length !== 1 ? "s" : ""}`}
        actions={
          <>
            <Link href="/catalog/import">
              <Button variant="outline" size="sm" className="border-dm-border text-dm-text-muted hover:text-dm-text">
                <Upload className="h-4 w-4 mr-1.5" />
                Importar
              </Button>
            </Link>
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
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => <ProductCardSkeleton key={i} />)}
        </div>
      ) : products.length === 0 ? (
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
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {products.map((product) => {
            const cover = product.images.find((i) => i.isCover);
            return (
              <Link key={product.id} href={`/catalog/${product.id}`}>
                <article className="card-base overflow-hidden hover:shadow-dm-md transition-shadow group cursor-pointer">
                  <div className="aspect-square bg-dm-bg overflow-hidden">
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
                  </div>
                  <div className="p-3">
                    <p className="text-[10px] font-mono text-dm-text-muted mb-1 truncate">{product.sku}</p>
                    <p className="text-sm font-medium text-dm-text line-clamp-2 leading-snug mb-2">
                      {product.title}
                    </p>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-price text-sm">
                        {product.price > 0 ? formatPrice(product.price) : <span className="text-dm-text-muted text-xs">Sin precio</span>}
                      </span>
                      <StatusBadge status={product.status} />
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <p className="text-[10px] text-dm-text-muted">Stock: {product.stock}</p>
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
    </div>
  );
}
