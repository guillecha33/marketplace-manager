"use client";

/**
 * /tienda — Catálogo público (micro-tienda) de Disfraces Mary.
 *
 * Página standalone, sin sidebar ni navegación admin.
 * Mobile-first, ligera, con WhatsApp como canal de contacto.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import { Search, X, Share2, ChevronLeft, ChevronRight, ShoppingBag, Phone } from "lucide-react";

// ── Configuración ──────────────────────────────────────────────────────────────
const WHATSAPP_NUMBER = "526561234567"; // Cambiar al número real
const FACEBOOK_URL = "https://www.facebook.com/DisfracesMaryCDJuarez";
const GOLD = "#B88A44";
const PAGE_SIZE = 20;

// ── Tipos ──────────────────────────────────────────────────────────────────────
interface CoverImage {
  url: string;
}

interface CatalogProduct {
  id: string;
  title: string;
  price: number;
  salePrice: number | null;
  category: string;
  season: string;
  condition: string;
  coverImage: CoverImage | null;
}

interface ProductDetail {
  id: string;
  title: string;
  description: string;
  price: number;
  salePrice: number | null;
  category: string;
  season: string;
  condition: string;
  stock: number;
  images: { url: string; isCover: boolean; order: number }[];
}

interface CatalogResponse {
  products: CatalogProduct[];
  total: number;
  page: number;
  pages: number;
  categories: string[];
  seasons: string[];
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function formatPrice(n: number) {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function whatsappUrl(title: string, price: number) {
  const text = encodeURIComponent(`Hola! Me interesa: ${title} (${formatPrice(price)})`);
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${text}`;
}

// ── Componente principal ───────────────────────────────────────────────────────
export default function TiendaPage() {
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [categories, setCategories] = useState<string[]>([]);
  const [seasons, setSeasons] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedSeason, setSelectedSeason] = useState("");

  // Detail modal
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // ── Fetch products ─────────────────────────────────────────────────────────
  const fetchProducts = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      const params = new URLSearchParams();
      params.set("page", String(pageNum));
      params.set("limit", String(PAGE_SIZE));
      if (search) params.set("search", search);
      if (selectedCategory) params.set("category", selectedCategory);
      if (selectedSeason) params.set("season", selectedSeason);

      try {
        const res = await fetch(`/api/tienda?${params.toString()}`);
        if (!res.ok) throw new Error("fetch failed");
        const data: CatalogResponse = await res.json();

        if (append) {
          setProducts((prev) => [...prev, ...data.products]);
        } else {
          setProducts(data.products);
        }
        setTotal(data.total);
        setPage(data.page);
        setPages(data.pages);
        setCategories(data.categories);
        setSeasons(data.seasons);
      } catch {
        // silent
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, selectedCategory, selectedSeason],
  );

  // Initial load + filter changes
  useEffect(() => {
    fetchProducts(1, false);
  }, [fetchProducts]);

  // Debounced search
  function handleSearchInput(val: string) {
    setSearchInput(val);
    clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => setSearch(val), 400);
  }

  // ── Open product detail ────────────────────────────────────────────────────
  async function openDetail(id: string) {
    setDetailOpen(true);
    setDetailLoading(true);
    setGalleryIndex(0);
    try {
      const res = await fetch(`/api/tienda/${id}`);
      if (!res.ok) throw new Error("not found");
      const data: ProductDetail = await res.json();
      setDetail(data);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    setDetailOpen(false);
    setDetail(null);
  }

  // ── Share ──────────────────────────────────────────────────────────────────
  async function handleShare() {
    if (!detail) return;
    const url = `${window.location.origin}/tienda?product=${detail.id}`;
    const shareData = { title: detail.title, text: `${detail.title} - ${formatPrice(detail.salePrice ?? detail.price)}`, url };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch { /* cancelled */ }
    } else {
      await navigator.clipboard.writeText(url);
      alert("Enlace copiado al portapapeles");
    }
  }

  // ── Check URL for product param on load ────────────────────────────────────
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const productId = urlParams.get("product");
    if (productId) openDetail(productId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-white">
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col items-center gap-3">
          {/* Logo + Title */}
          <div className="flex items-center gap-3">
            <Image
              src="/logo-dm.png"
              alt="Disfraces Mary"
              width={56}
              height={56}
              className="rounded-full"
              priority
            />
            <div>
              <h1 className="text-xl font-bold" style={{ color: GOLD }}>
                Disfraces Mary
              </h1>
              <p className="text-xs text-gray-500">Catalogo de productos</p>
            </div>
          </div>

          {/* Search bar */}
          <div className="w-full max-w-md relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar productos..."
              value={searchInput}
              onChange={(e) => handleSearchInput(e.target.value)}
              className="w-full pl-9 pr-9 py-2.5 rounded-full border-2 text-sm focus:outline-none transition-colors"
              style={{ borderColor: GOLD }}
            />
            {searchInput && (
              <button
                onClick={() => { setSearchInput(""); setSearch(""); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5"
              >
                <X className="w-4 h-4 text-gray-400" />
              </button>
            )}
          </div>
        </div>

        {/* Category pills */}
        {categories.length > 0 && (
          <div className="max-w-6xl mx-auto px-4 pb-2 overflow-x-auto scrollbar-hide">
            <div className="flex gap-2 min-w-max">
              <button
                onClick={() => setSelectedCategory("")}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  !selectedCategory
                    ? "text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
                style={!selectedCategory ? { backgroundColor: GOLD } : undefined}
              >
                Todos
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(selectedCategory === cat ? "" : cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedCategory === cat
                      ? "text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                  style={selectedCategory === cat ? { backgroundColor: GOLD } : undefined}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Season pills */}
        {seasons.length > 0 && (
          <div className="max-w-6xl mx-auto px-4 pb-2 overflow-x-auto scrollbar-hide">
            <div className="flex gap-2 min-w-max">
              <button
                onClick={() => setSelectedSeason("")}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
                  !selectedSeason
                    ? "text-white border-transparent"
                    : "border-gray-300 text-gray-600 hover:bg-gray-50"
                }`}
                style={!selectedSeason ? { backgroundColor: GOLD } : undefined}
              >
                Todas las temporadas
              </button>
              {seasons.map((s) => (
                <button
                  key={s}
                  onClick={() => setSelectedSeason(selectedSeason === s ? "" : s)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
                    selectedSeason === s
                      ? "text-white border-transparent"
                      : "border-gray-300 text-gray-600 hover:bg-gray-50"
                  }`}
                  style={selectedSeason === s ? { backgroundColor: GOLD } : undefined}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* ── Product Grid ────────────────────────────────────────────────────── */}
      <main className="max-w-6xl mx-auto px-4 py-6">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="aspect-square bg-gray-200 rounded-xl" />
                <div className="mt-2 h-4 bg-gray-200 rounded w-3/4" />
                <div className="mt-1 h-4 bg-gray-200 rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-20">
            <ShoppingBag className="mx-auto w-16 h-16 text-gray-300 mb-4" />
            <p className="text-gray-500 text-lg">No se encontraron productos</p>
            {(search || selectedCategory || selectedSeason) && (
              <button
                onClick={() => { setSearch(""); setSearchInput(""); setSelectedCategory(""); setSelectedSeason(""); }}
                className="mt-3 text-sm underline"
                style={{ color: GOLD }}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-500 mb-4">
              {products.length} de {total} productos
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {products.map((p) => (
                <button
                  key={p.id}
                  onClick={() => openDetail(p.id)}
                  className="text-left group bg-white rounded-xl border border-gray-100 overflow-hidden hover:shadow-md transition-shadow"
                >
                  {/* Image */}
                  <div className="aspect-square relative bg-gray-100 overflow-hidden">
                    {p.coverImage ? (
                      <Image
                        src={p.coverImage.url}
                        alt={p.title}
                        fill
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <ShoppingBag className="w-10 h-10 text-gray-300" />
                      </div>
                    )}
                    {/* Used badge */}
                    {p.condition === "used" && (
                      <span className="absolute top-2 left-2 bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                        Usado
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="p-2.5">
                    <h3 className="text-sm font-medium text-gray-800 line-clamp-2 leading-tight">
                      {p.title}
                    </h3>
                    <div className="mt-1.5 flex items-baseline gap-1.5 flex-wrap">
                      {p.salePrice ? (
                        <>
                          <span className="text-sm font-bold text-green-600">
                            {formatPrice(p.salePrice)}
                          </span>
                          <span className="text-xs text-gray-400 line-through">
                            {formatPrice(p.price)}
                          </span>
                        </>
                      ) : (
                        <span className="text-sm font-bold" style={{ color: GOLD }}>
                          {formatPrice(p.price)}
                        </span>
                      )}
                    </div>
                    <span className="mt-1 inline-block text-[10px] text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded">
                      {p.category}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Load more */}
            {page < pages && (
              <div className="text-center mt-8">
                <button
                  onClick={() => fetchProducts(page + 1, true)}
                  disabled={loadingMore}
                  className="px-8 py-3 rounded-full text-white font-medium text-sm transition-opacity disabled:opacity-50"
                  style={{ backgroundColor: GOLD }}
                >
                  {loadingMore ? "Cargando..." : "Cargar mas"}
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer className="border-t border-gray-100 bg-gray-50 mt-8">
        <div className="max-w-6xl mx-auto px-4 py-8 text-center space-y-4">
          <p className="font-bold text-lg" style={{ color: GOLD }}>Disfraces Mary</p>
          <div className="flex justify-center gap-4">
            <a
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-gray-500 hover:text-gray-700 underline"
            >
              Visitanos en Facebook
            </a>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-green-600 hover:text-green-700 font-medium"
            >
              <Phone className="w-4 h-4" /> WhatsApp
            </a>
          </div>
          <p className="text-xs text-gray-400">&copy; 2026 Disfraces Mary</p>
        </div>
      </footer>

      {/* ── Product Detail Modal ────────────────────────────────────────────── */}
      {detailOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center"
          onClick={(e) => { if (e.target === e.currentTarget) closeDetail(); }}
        >
          <div className="bg-white w-full sm:max-w-lg sm:rounded-2xl max-h-[95vh] overflow-y-auto rounded-t-2xl">
            {detailLoading ? (
              <div className="p-8 text-center">
                <div className="animate-spin w-8 h-8 border-2 border-gray-300 border-t-amber-500 rounded-full mx-auto" />
                <p className="mt-3 text-sm text-gray-400">Cargando...</p>
              </div>
            ) : !detail ? (
              <div className="p-8 text-center">
                <p className="text-gray-500">Producto no encontrado</p>
                <button onClick={closeDetail} className="mt-3 text-sm underline" style={{ color: GOLD }}>
                  Cerrar
                </button>
              </div>
            ) : (
              <>
                {/* Close button */}
                <button
                  onClick={closeDetail}
                  className="sticky top-2 right-2 float-right z-10 bg-white/80 backdrop-blur rounded-full p-2 m-2 shadow"
                >
                  <X className="w-5 h-5" />
                </button>

                {/* Image gallery */}
                <div className="relative aspect-square bg-gray-100">
                  {detail.images.length > 0 ? (
                    <>
                      <Image
                        src={detail.images[galleryIndex]?.url ?? ""}
                        alt={detail.title}
                        fill
                        sizes="(max-width: 640px) 100vw, 512px"
                        className="object-cover"
                        priority
                      />
                      {detail.images.length > 1 && (
                        <>
                          <button
                            onClick={() => setGalleryIndex((i) => (i - 1 + detail.images.length) % detail.images.length)}
                            className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/80 rounded-full p-1.5 shadow"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => setGalleryIndex((i) => (i + 1) % detail.images.length)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/80 rounded-full p-1.5 shadow"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                          {/* Dots */}
                          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                            {detail.images.map((_, i) => (
                              <button
                                key={i}
                                onClick={() => setGalleryIndex(i)}
                                className={`w-2 h-2 rounded-full transition-colors ${
                                  i === galleryIndex ? "bg-white" : "bg-white/50"
                                }`}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ShoppingBag className="w-16 h-16 text-gray-300" />
                    </div>
                  )}
                </div>

                {/* Product info */}
                <div className="p-5 space-y-4">
                  <h2 className="text-xl font-bold text-gray-900">{detail.title}</h2>

                  {/* Price */}
                  <div className="flex items-baseline gap-2">
                    {detail.salePrice ? (
                      <>
                        <span className="text-2xl font-bold text-green-600">
                          {formatPrice(detail.salePrice)}
                        </span>
                        <span className="text-base text-gray-400 line-through">
                          {formatPrice(detail.price)}
                        </span>
                      </>
                    ) : (
                      <span className="text-2xl font-bold" style={{ color: GOLD }}>
                        {formatPrice(detail.price)}
                      </span>
                    )}
                  </div>

                  {/* Badges */}
                  <div className="flex flex-wrap gap-2">
                    {detail.condition === "used" && (
                      <span className="bg-amber-100 text-amber-700 text-xs font-medium px-2 py-1 rounded-full">
                        Usado
                      </span>
                    )}
                    <span className="bg-gray-100 text-gray-600 text-xs font-medium px-2 py-1 rounded-full">
                      {detail.category}
                    </span>
                    {detail.season && (
                      <span className="bg-purple-50 text-purple-600 text-xs font-medium px-2 py-1 rounded-full">
                        {detail.season}
                      </span>
                    )}
                  </div>

                  {/* Stock */}
                  <p className="text-sm text-gray-500">
                    {detail.stock > 5
                      ? "Disponible"
                      : detail.stock > 1
                        ? `Solo ${detail.stock} disponibles`
                        : "Ultimo disponible"}
                  </p>

                  {/* Description */}
                  {detail.description && (
                    <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
                      {detail.description}
                    </p>
                  )}

                  {/* Action buttons */}
                  <div className="flex gap-3 pt-2">
                    <a
                      href={whatsappUrl(detail.title, detail.salePrice ?? detail.price)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-full text-white font-medium text-sm bg-green-500 hover:bg-green-600 transition-colors"
                      style={{ minHeight: 44 }}
                    >
                      <Phone className="w-4 h-4" />
                      Preguntar por WhatsApp
                    </a>
                    <button
                      onClick={handleShare}
                      className="p-3.5 rounded-full border border-gray-200 hover:bg-gray-50 transition-colors"
                      style={{ minHeight: 44, minWidth: 44 }}
                      title="Compartir"
                    >
                      <Share2 className="w-5 h-5 text-gray-500" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
