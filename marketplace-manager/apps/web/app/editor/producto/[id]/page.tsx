"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useParams } from "next/navigation";

interface ProductImage {
  id: string;
  url: string;
  order: number;
  isCover: boolean;
}

interface ProductData {
  id: string;
  title: string;
  description: string;
  status: string;
  condition?: "new" | "used";
  images: ProductImage[];
}

export default function EditarProductoPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const productId = params.id;

  const extraInputRef = useRef<HTMLInputElement>(null);
  const [product, setProduct] = useState<ProductData | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [condition, setCondition] = useState<"new" | "used">("new");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (productId) void loadProduct();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  async function loadProduct() {
    setLoading(true);
    try {
      const res = await fetch(`/api/products/${productId}`);
      if (!res.ok) throw new Error("Producto no encontrado");
      const data = await res.json() as ProductData;
      setProduct(data);
      setTitle(data.title);
      setDescription(data.description);
      setCondition(data.condition ?? "new");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!title.trim()) {
      setError("El nombre es requerido.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/products/${productId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), description: description.trim(), condition }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "Error al guardar");
      }
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setSaving(false);
    }
  }

  async function addImages(files: FileList | null) {
    if (!files || files.length === 0) return;
    const form = new FormData();
    for (const f of Array.from(files)) form.append("files", f);
    try {
      const res = await fetch(`/api/products/${productId}/images`, {
        method: "POST",
        body: form,
      });
      if (res.ok) {
        await loadProduct();
      } else {
        const data = await res.json() as { error?: string };
        setError(data.error ?? "Error al subir imágenes");
      }
    } catch {
      setError("Error de conexión al subir imágenes");
    }
  }

  async function moveImage(imageId: string, currentOrder: number, direction: "up" | "down") {
    if (!product) return;
    const sorted = [...product.images].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((img) => img.id === imageId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;

    const moves = [
      { imageId: sorted[idx].id, order: sorted[swapIdx].order },
      { imageId: sorted[swapIdx].id, order: currentOrder },
    ];

    try {
      const res = await fetch(`/api/products/${productId}/images`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moves }),
      });
      if (res.ok) await loadProduct();
    } catch {
      setError("Error al reordenar");
    }
  }

  async function deleteImage(imageId: string) {
    try {
      const res = await fetch(
        `/api/products/${productId}/images?imageId=${imageId}`,
        { method: "DELETE" }
      );
      if (res.ok) await loadProduct();
    } catch {
      setError("Error al eliminar imagen");
    }
  }

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 bg-gray-200 rounded w-1/2" />
        <div className="h-40 bg-gray-200 rounded-xl" />
        <div className="h-10 bg-gray-200 rounded-xl" />
      </div>
    );
  }

  if (error && !product) {
    return (
      <div className="text-center py-10 text-gray-500">
        <p>{error}</p>
        <button onClick={() => router.back()} className="mt-4 text-purple-600 underline">
          Volver
        </button>
      </div>
    );
  }

  const sortedImages = product ? [...product.images].sort((a, b) => a.order - b.order) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={() => router.back()} className="text-gray-500 hover:text-gray-700">
          ← Volver
        </button>
        <h1 className="text-lg font-semibold text-gray-900 truncate">
          {product?.title || "Producto"}
        </h1>
      </div>

      {error && (
        <div className="bg-red-50 text-red-700 text-sm rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-green-50 text-green-700 text-sm rounded-xl px-4 py-3">
          Cambios guardados
        </div>
      )}

      {/* Imágenes actuales */}
      <section className="bg-white rounded-xl p-4 shadow-sm space-y-3">
        <h2 className="text-sm font-semibold text-gray-700">Imágenes</h2>
        {sortedImages.length === 0 ? (
          <p className="text-sm text-gray-400">Sin imágenes todavía.</p>
        ) : (
          <div className="space-y-2">
            {sortedImages.map((img, i) => (
              <div key={img.id} className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={`Imagen ${i + 1}`}
                  className="w-16 h-16 object-cover rounded-lg flex-shrink-0"
                />
                <div className="flex-1">
                  {i === 0 && (
                    <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">
                      Portada
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <button
                    onClick={() => void moveImage(img.id, img.order, "up")}
                    disabled={i === 0}
                    className="text-xs px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200
                               disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => void moveImage(img.id, img.order, "down")}
                    disabled={i === sortedImages.length - 1}
                    className="text-xs px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200
                               disabled:opacity-30"
                  >
                    ↓
                  </button>
                </div>
                <button
                  onClick={() => void deleteImage(img.id)}
                  className="text-red-400 hover:text-red-600 text-sm px-2"
                  aria-label="Eliminar imagen"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={() => extraInputRef.current?.click()}
          className="w-full py-2 text-sm border border-dashed border-gray-300 rounded-lg
                     text-gray-500 hover:border-purple-300 hover:text-purple-600 transition-colors"
        >
          + Agregar imágenes
        </button>
        <input
          ref={extraInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => void addImages(e.target.files)}
        />
      </section>

      {/* Detalles editables */}
      <section className="bg-white rounded-xl p-4 shadow-sm space-y-4">
        <h2 className="text-sm font-semibold text-gray-700">Detalles</h2>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm
                       focus:outline-none focus:ring-2 focus:ring-purple-400"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm
                       focus:outline-none focus:ring-2 focus:ring-purple-400 resize-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Condición</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCondition("new")}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                condition === "new"
                  ? "bg-purple-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              Nuevo
            </button>
            <button
              type="button"
              onClick={() => setCondition("used")}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                condition === "used"
                  ? "bg-purple-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              Usado
            </button>
          </div>
        </div>
      </section>

      <button
        onClick={() => void handleSave()}
        disabled={saving}
        className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700
                   disabled:bg-purple-300 text-white font-medium text-sm transition-colors"
      >
        {saving ? "Guardando..." : "Guardar cambios"}
      </button>
    </div>
  );
}
