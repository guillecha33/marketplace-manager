"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Step = "photos" | "details" | "preview";

interface PhotoPreview {
  file: File;
  objectUrl: string;
}

interface SavedProduct {
  id: string;
  title: string;
  sku: string;
}

export default function NuevoProductoPage() {
  const router = useRouter();
  const extraInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("photos");
  const [photos, setPhotos] = useState<PhotoPreview[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [condition, setCondition] = useState<"new" | "used">("new");
  const [saving, setSaving] = useState(false);
  const [savedProduct, setSavedProduct] = useState<SavedProduct | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Cargar fotos pendientes del paso anterior (desde editor-home)
  useEffect(() => {
    const pendingFiles = (window as unknown as Record<string, unknown>).__editorPendingFiles as File[] | undefined;
    if (pendingFiles && pendingFiles.length > 0) {
      const previews: PhotoPreview[] = pendingFiles.map((f) => ({
        file: f,
        objectUrl: URL.createObjectURL(f),
      }));
      setPhotos(previews);
      delete (window as unknown as Record<string, unknown>).__editorPendingFiles;
      sessionStorage.removeItem("editor-pending-files-count");
    }
  }, []);

  // Limpiar object URLs al desmontar
  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.objectUrl));
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const newPreviews: PhotoPreview[] = Array.from(files).map((f) => ({
      file: f,
      objectUrl: URL.createObjectURL(f),
    }));
    setPhotos((prev) => [...prev, ...newPreviews]);
  }

  function moveUp(index: number) {
    if (index === 0) return;
    setPhotos((prev) => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
  }

  function moveDown(index: number) {
    setPhotos((prev) => {
      if (index >= prev.length - 1) return prev;
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next;
    });
  }

  function removePhoto(index: number) {
    setPhotos((prev) => {
      URL.revokeObjectURL(prev[index].objectUrl);
      return prev.filter((_, i) => i !== index);
    });
  }

  async function handleSave() {
    if (!title.trim()) {
      setError("El nombre del producto es requerido.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      // Paso 1: crear producto borrador
      const createRes = await fetch("/api/editor/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), description: description.trim(), condition }),
      });
      if (!createRes.ok) {
        const data = await createRes.json() as { error?: string };
        throw new Error(data.error ?? "Error al crear producto");
      }
      const product = await createRes.json() as SavedProduct;

      // Paso 2: subir imágenes
      if (photos.length > 0) {
        const form = new FormData();
        for (const { file } of photos) {
          form.append("files", file);
        }
        const imgRes = await fetch(`/api/products/${product.id}/images`, {
          method: "POST",
          body: form,
        });
        if (!imgRes.ok) {
          // Producto creado pero imágenes fallaron — mostrar aviso pero continuar
          console.warn("Algunas imágenes no pudieron subirse");
        }
      }

      setSavedProduct(product);
      setStep("preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setSaving(false);
    }
  }

  function resetForm() {
    photos.forEach((p) => URL.revokeObjectURL(p.objectUrl));
    setPhotos([]);
    setTitle("");
    setDescription("");
    setCondition("new");
    setSavedProduct(null);
    setError(null);
    setStep("photos");
  }

  // ── Paso 1: Fotos ────────────────────────────────────────────────────────────
  if (step === "photos") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => router.back()} className="text-gray-500 hover:text-gray-700">
            ← Volver
          </button>
          <h1 className="text-lg font-semibold text-gray-900">Fotos del producto</h1>
        </div>

        {photos.length === 0 ? (
          <div
            className="border-2 border-dashed border-gray-300 rounded-xl p-10
                       flex flex-col items-center gap-3 text-gray-400"
          >
            <span className="text-4xl">📷</span>
            <p className="text-sm text-center">No hay fotos seleccionadas</p>
          </div>
        ) : (
          <div className="space-y-2">
            {photos.map((p, i) => (
              <div
                key={p.objectUrl}
                className="bg-white rounded-xl p-3 flex items-center gap-3 shadow-sm"
              >
                {/* Miniatura */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.objectUrl}
                  alt={`Foto ${i + 1}`}
                  className="w-16 h-16 object-cover rounded-lg flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-500 truncate">{p.file.name}</p>
                  {i === 0 && (
                    <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">
                      Portada
                    </span>
                  )}
                </div>
                {/* Controles orden */}
                <div className="flex flex-col gap-1">
                  <button
                    onClick={() => moveUp(i)}
                    disabled={i === 0}
                    className="text-xs px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200
                               disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => moveDown(i)}
                    disabled={i === photos.length - 1}
                    className="text-xs px-2 py-0.5 rounded bg-gray-100 hover:bg-gray-200
                               disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    ↓
                  </button>
                </div>
                <button
                  onClick={() => removePhoto(i)}
                  className="text-red-400 hover:text-red-600 text-sm px-2"
                  aria-label="Eliminar foto"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Agregar más fotos */}
        <button
          onClick={() => extraInputRef.current?.click()}
          className="w-full py-3 rounded-xl border-2 border-dashed border-gray-300
                     text-gray-500 text-sm hover:border-purple-300 hover:text-purple-600
                     transition-colors"
        >
          + Agregar fotos
        </button>
        <input
          ref={extraInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />

        <button
          onClick={() => setStep("details")}
          className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700
                     text-white font-medium text-sm transition-colors"
        >
          Continuar
        </button>
      </div>
    );
  }

  // ── Paso 2: Detalles ─────────────────────────────────────────────────────────
  if (step === "details") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => setStep("photos")} className="text-gray-500 hover:text-gray-700">
            ← Volver
          </button>
          <h1 className="text-lg font-semibold text-gray-900">Detalles del producto</h1>
        </div>

        {error && (
          <div className="bg-red-50 text-red-700 text-sm rounded-xl px-4 py-3">
            {error}
          </div>
        )}

        <div className="bg-white rounded-xl p-4 space-y-4 shadow-sm">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nombre del producto
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Disfraz de..."
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm
                         focus:outline-none focus:ring-2 focus:ring-purple-400"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Descripción
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe el producto..."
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
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700
                     disabled:bg-purple-300 text-white font-medium text-sm transition-colors"
        >
          {saving ? "Guardando..." : "Guardar borrador"}
        </button>
      </div>
    );
  }

  // ── Paso 3: Preview guardado ─────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl p-6 shadow-sm text-center space-y-3">
        <div className="text-4xl">✓</div>
        <h1 className="text-lg font-semibold text-gray-900">Borrador guardado</h1>
        {savedProduct && (
          <p className="text-sm text-gray-500">
            {savedProduct.title} fue guardado como borrador.
          </p>
        )}
      </div>

      <button
        onClick={() => savedProduct && router.push(`/editor/producto/${savedProduct.id}`)}
        className="w-full py-3 rounded-xl bg-white border border-purple-200
                   text-purple-700 font-medium text-sm hover:bg-purple-50 transition-colors"
      >
        Ver producto
      </button>

      <button
        onClick={resetForm}
        className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-700
                   text-white font-medium text-sm transition-colors"
      >
        Agregar otro producto
      </button>
    </div>
  );
}
