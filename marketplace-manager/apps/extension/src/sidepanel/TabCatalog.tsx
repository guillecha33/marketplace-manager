import { useState, useEffect } from "react";
import type { Product, Draft } from "../types";
import { fetchDrafts, AuthError } from "../api";
import { getApiBase } from "../lib/config";
import { IconSearch, IconCopy, IconCheck } from "./Icons";

interface Props {
  products: Product[];
  selectedProduct: Product | null;
  onSelectProduct: (product: Product) => void;
  onDraftsLoaded: (drafts: Draft[]) => void;
  onNavigatePrepare: () => void;
}

export function TabCatalog({
  products,
  selectedProduct,
  onSelectProduct,
  onDraftsLoaded,
  onNavigatePrepare,
}: Props) {
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [apiBase, setApiBase] = useState("");

  useEffect(() => {
    getApiBase().then(setApiBase).catch(() => setApiBase(""));
  }, []);

  const filtered = products.filter(
    (p) =>
      p.title.toLowerCase().includes(query.toLowerCase()) ||
      p.sku.toLowerCase().includes(query.toLowerCase()) ||
      p.category.toLowerCase().includes(query.toLowerCase())
  );

  /** Construye la URL completa de una imagen relativa o absoluta.
   *  URLs externas (ej: disfracesmary.com) se pasan por el proxy /api/img
   *  del Manager para evitar bloqueo CSP en la extensión Chrome. */
  function imageUrl(url: string): string {
    if (!url) return "";
    // URL relativa del Manager → absoluta con apiBase
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      return `${apiBase}${url}`;
    }
    // URL del propio Manager → usar directo
    if (apiBase && url.startsWith(apiBase)) return url;
    if (url.includes("manager.disfracesmary.com")) return url;
    // URL externa (disfracesmary.com, etc.) → proxy
    return `${apiBase}/api/img?url=${encodeURIComponent(url)}`;
  }

  async function handleSelect(product: Product) {
    onSelectProduct(product);
    try {
      const drafts = await fetchDrafts();
      const productDrafts = drafts.filter((d) => d.product.id === product.id);
      onDraftsLoaded(productDrafts);
    } catch (err) {
      onDraftsLoaded([]);
      if (err instanceof AuthError) {
        // La sesión expiró; App.tsx se encargará del re-check en el próximo ciclo
        console.warn("[TabCatalog] Sesión expirada al cargar borradores");
      }
    }
  }

  async function handleCopySku(sku: string, id: string) {
    await navigator.clipboard.writeText(sku);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-gray-200">
        <div className="relative">
          <IconSearch className="w-4 h-4 absolute left-2.5 top-2.5 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por nombre, SKU, categoría..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <p className="text-xs text-gray-400 mt-1">{filtered.length} productos</p>
      </div>

      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 && (
          <p className="text-center text-gray-400 text-sm py-8">Sin resultados</p>
        )}
        {filtered.map((product) => {
          const cover = product.images.find((i) => i.isCover) ?? product.images[0];
          const isSelected = selectedProduct?.id === product.id;
          return (
            <div
              key={product.id}
              className={`border-b border-gray-100 cursor-pointer transition-colors ${
                isSelected ? "bg-blue-50 border-l-4 border-l-blue-500" : "hover:bg-gray-50"
              }`}
            >
              <div
                className="flex items-center gap-3 p-3"
                onClick={() => handleSelect(product)}
              >
                {cover ? (
                  <img
                    src={imageUrl(cover.url)}
                    alt={product.title}
                    className="w-12 h-12 object-cover rounded-md flex-shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 bg-gray-200 rounded-md flex-shrink-0 flex items-center justify-center text-gray-400 text-xs">
                    Sin foto
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{product.title}</p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-xs text-gray-500">{product.sku}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopySku(product.sku, product.id).catch(console.error);
                      }}
                      className="text-gray-400 hover:text-blue-500 transition-colors"
                      title="Copiar SKU"
                    >
                      {copiedId === product.id ? (
                        <IconCheck className="w-3 h-3 text-green-500" />
                      ) : (
                        <IconCopy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs font-semibold text-blue-700">
                      ${product.salePrice ?? product.price}
                    </span>
                    {product.salePrice && (
                      <span className="text-xs text-gray-400 line-through">${product.price}</span>
                    )}
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded-full ${
                        product.status === "ACTIVE"
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {product.status}
                    </span>
                  </div>
                </div>
              </div>

              {isSelected && (
                <div className="px-3 pb-3">
                  <button
                    onClick={onNavigatePrepare}
                    className="w-full text-sm bg-blue-600 hover:bg-blue-700 text-white py-1.5 rounded-md transition-colors"
                  >
                    Preparar publicación →
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
