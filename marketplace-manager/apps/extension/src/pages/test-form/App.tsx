import { StrictMode, useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Product } from "../../types";
import { fetchProducts, fetchProductById } from "../../api";
import "../../sidepanel/index.css";

const CATEGORIES = [
  "Electrónica",
  "Ropa y accesorios",
  "Hogar y jardín",
  "Juguetes y juegos",
  "Deportes",
  "Vehículos",
  "Inmuebles",
  "Otros",
];

const CONDITIONS = [
  { value: "new", label: "Nuevo" },
  { value: "like_new", label: "Usado - como nuevo" },
  { value: "good", label: "Usado - buen estado" },
];

function TestFormApp() {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [loading, setLoading] = useState(false);
  const [autofillDone, setAutofillDone] = useState(false);

  // Campos del formulario
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [condition, setCondition] = useState("new");
  const [location, setLocation] = useState("");
  const [images, setImages] = useState<{ url: string; isCover: boolean }[]>([]);

  const prevSelectedRef = useRef("");

  useEffect(() => {
    // Cargar lista de productos
    fetchProducts()
      .then(setProducts)
      .catch(() => setProducts([]));

    // Leer ?productId= de la URL
    const params = new URLSearchParams(window.location.search);
    const pid = params.get("productId");
    if (pid) {
      setSelectedProductId(pid);
    }
  }, []);

  // Auto-autofill si viene por URL
  useEffect(() => {
    if (
      selectedProductId &&
      selectedProductId !== prevSelectedRef.current &&
      products.length > 0
    ) {
      prevSelectedRef.current = selectedProductId;
      void handleAutofill(selectedProductId);
    }
  }, [selectedProductId, products]);

  async function handleAutofill(productId?: string) {
    const id = productId ?? selectedProductId;
    if (!id) return;
    setLoading(true);
    try {
      const product = await fetchProductById(id);
      setTitle(product.title);
      setDescription(product.description);
      setPrice(String(product.salePrice ?? product.price));
      setCategory(product.category ?? CATEGORIES[0] ?? "");
      setCondition("new");
      setLocation("");
      setImages(product.images);
      setAutofillDone(true);
      setTimeout(() => setAutofillDone(false), 3000);
    } catch (err) {
      alert("Error al cargar el producto: " + (err instanceof Error ? err.message : "Desconocido"));
    } finally {
      setLoading(false);
    }
  }

  function downloadImage(url: string, index: number) {
    const a = document.createElement("a");
    a.href = url;
    a.download = `producto-imagen-${index + 1}.jpg`;
    a.target = "_blank";
    a.click();
  }

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Aviso */}
        <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 mb-6 text-sm text-amber-800">
          <strong>Pagina de pruebas local.</strong> Los datos se autocompletan aqui, no en Facebook.
          Esta pagina simula el formulario de Facebook Marketplace para facilitar el copiado de informacion.
        </div>

        <div className="bg-white rounded-xl shadow-sm p-6">
          <h1 className="text-xl font-bold text-gray-900 mb-6">
            Formulario de prueba — Marketplace Manager
          </h1>

          {/* Selector de producto */}
          <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
            <label className="block text-sm font-semibold text-blue-800 mb-2">
              Producto a autocompletar
            </label>
            <div className="flex gap-2">
              <select
                className="flex-1 text-sm border border-gray-300 rounded-md py-2 px-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
              >
                <option value="">— Selecciona un producto —</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.sku})
                  </option>
                ))}
              </select>
              <button
                onClick={() => void handleAutofill()}
                disabled={!selectedProductId || loading}
                className="text-sm bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white px-4 py-2 rounded-md transition-colors whitespace-nowrap"
              >
                {loading ? "Cargando..." : "Autocompletar"}
              </button>
            </div>
            {autofillDone && (
              <p className="text-xs text-green-700 mt-2 font-medium">
                Formulario autocompletado con los datos del producto.
              </p>
            )}
          </div>

          {/* Formulario */}
          <div className="space-y-5">
            {/* Título */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Titulo del anuncio
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="ej. Zapatos deportivos talla 10"
                className="w-full border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Descripción */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Descripcion
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe el producto..."
                rows={5}
                className="w-full border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
            </div>

            {/* Precio */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Precio (MXN)
              </label>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                min="0"
                step="0.01"
                className="w-full border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Categoría */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— Seleccionar —</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Condición */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Condicion
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="w-full border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>

            {/* Ubicación */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                Ubicacion
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ciudad, Estado"
                className="w-full border border-gray-300 rounded-md py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Imágenes */}
            {images.length > 0 && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Imagenes del producto
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {images.map((img, idx) => (
                    <div key={idx} className="relative group">
                      <img
                        src={img.url}
                        alt={`Imagen ${idx + 1}`}
                        className="w-full aspect-square object-cover rounded-md border border-gray-200"
                      />
                      {img.isCover && (
                        <span className="absolute top-1 left-1 text-xs bg-blue-600 text-white px-1.5 py-0.5 rounded">
                          Portada
                        </span>
                      )}
                      <button
                        onClick={() => downloadImage(img.url, idx)}
                        className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-40 flex items-center justify-center transition-all rounded-md"
                      >
                        <span className="text-white text-xs opacity-0 group-hover:opacity-100 font-semibold">
                          Descargar
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => images.forEach((img, idx) => downloadImage(img.url, idx))}
                  className="mt-2 w-full text-sm border border-gray-300 hover:bg-gray-50 text-gray-700 py-2 rounded-md transition-colors"
                >
                  Descargar todas las fotos
                </button>
              </div>
            )}

            {/* Botón simular envío */}
            <div className="pt-2 border-t border-gray-200">
              <p className="text-xs text-gray-400 mb-3 italic">
                Este formulario es de prueba. No publiques directamente desde aqui; usa el formulario real de Facebook Marketplace.
              </p>
              <button
                type="button"
                className="w-full bg-gray-200 text-gray-500 py-2 rounded-md text-sm cursor-not-allowed"
                disabled
              >
                Publicar en Facebook (deshabilitado — usa el formulario real)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("No se encontró #root");

createRoot(root).render(
  <StrictMode>
    <TestFormApp />
  </StrictMode>
);
