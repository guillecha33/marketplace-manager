"use client";

import { useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface PhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

type Audience = "baby" | "child" | "adult";

const AUDIENCE_SIZES: Record<Audience, string[]> = {
  baby: ["0-6m", "6-12m", "12-18m", "18-24m"],
  child: ["2", "3", "4", "5", "6", "7", "8", "10", "12", "14"],
  adult: ["XS", "S", "M", "L", "XL", "XXL"],
};

const AUDIENCE_LABELS: Record<Audience, string> = {
  baby: "Bebé",
  child: "Niño/a",
  adult: "Adulto",
};

// ─── Helpers de UI ────────────────────────────────────────────────────────────

function cls(...classes: (string | false | undefined | null)[]) {
  return classes.filter(Boolean).join(" ");
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function QuickAddPage() {
  const router = useRouter();

  // ── Fotos ──
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // ── Formulario ──
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState<Audience>("adult");
  const [selectedSizes, setSelectedSizes] = useState<string[]>(["M"]);
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("1");
  const [condition, setCondition] = useState<"new" | "used">("new");
  const [description, setDescription] = useState("");
  const [offerSave, setOfferSave] = useState(true);

  // ── Estados UI ──
  const [step, setStep] = useState<"form" | "preview" | "saving" | "done">("form");
  const [preview, setPreview] = useState<{ sku: string; title: string } | null>(null);
  const [generatingAI, setGeneratingAI] = useState(false);
  const [aiTitle, setAiTitle] = useState("");
  const [aiDesc, setAiDesc] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);

  // ─── Gestión de fotos ────────────────────────────────────────────────────────

  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const newPhotos: PhotoItem[] = Array.from(files).map((file) => ({
      id: `${Date.now()}-${Math.random()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPhotos((prev) => [...prev, ...newPhotos].slice(0, 10));
  }, []);

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const item = prev.find((p) => p.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  function movePhoto(id: string, dir: -1 | 1) {
    setPhotos((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx < 0) return prev;
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }

  // ─── Tallas ──────────────────────────────────────────────────────────────────

  function toggleSize(size: string) {
    setSelectedSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  }

  function handleAudienceChange(a: Audience) {
    setAudience(a);
    setSelectedSizes([]);
  }

  // ─── Generación con IA ───────────────────────────────────────────────────────

  async function generateAI() {
    if (!title) return;
    setGeneratingAI(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: "quick-add",
          title,
          category: "Disfraces",
          price: parseFloat(price) || 0,
          description,
          sizes: selectedSizes.join(", "),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setAiTitle(data.title ?? "");
        setAiDesc(data.description ?? "");
      }
    } catch { /* ignorar */ }
    finally { setGeneratingAI(false); }
  }

  // ─── Validación antes de previsualizar ───────────────────────────────────────

  function validate(): string | null {
    if (!title.trim()) return "Escribe el nombre del disfraz";
    if (selectedSizes.length === 0) return "Selecciona al menos una talla";
    if (!price || parseFloat(price) <= 0) return "Ingresa un precio válido";
    return null;
  }

  async function handleContinue() {
    const err = validate();
    if (err) { setError(err); return; }
    setError(null);
    setStep("preview");
    if (!aiTitle) await generateAI();
  }

  // ─── Guardado ────────────────────────────────────────────────────────────────

  async function handleSave() {
    setStep("saving");
    setError(null);
    try {
      // 1. Crear producto + variantes
      const res = await fetch("/api/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: aiTitle || title,
          audience,
          sizes: selectedSizes,
          price: parseFloat(price),
          stock: parseInt(stock) || 1,
          condition,
          description: aiDesc || description,
          category: "Disfraces",
          status: "DRAFT",
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? "Error al crear producto");
      }

      const created = await res.json() as { productId: string; sku: string; title: string };
      setSavedProductId(created.productId);
      setPreview({ sku: created.sku, title: created.title });

      // 2. Subir fotos si hay
      if (photos.length > 0) {
        const form = new FormData();
        photos.forEach((p) => form.append("files", p.file));
        await fetch(`/api/products/${created.productId}/images`, {
          method: "POST",
          body: form,
        });
      }

      // 3. Ofrecer guardar fotos en dispositivo (descarga)
      if (offerSave && photos.length > 0) {
        for (const photo of photos) {
          const a = document.createElement("a");
          a.href = photo.previewUrl;
          a.download = photo.file.name;
          a.click();
          await new Promise<void>((r) => setTimeout(r, 300));
        }
      }

      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar");
      setStep("preview");
    }
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  if (step === "done" && savedProductId) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 gap-6 text-center">
        <div className="text-6xl">✅</div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">¡Producto guardado!</h1>
          <p className="text-gray-500 mt-1">{preview?.sku}</p>
          <p className="text-sm text-yellow-600 mt-2 bg-yellow-50 rounded-lg p-3">
            Guardado como <strong>borrador</strong>. Ábrelo en el catálogo para publicar.
          </p>
          {offerSave && photos.length > 0 && (
            <p className="text-xs text-gray-400 mt-2">
              Las fotos se descargaron. Si no aparecieron en Galería, búscalas en Descargas.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 w-full max-w-xs">
          <a
            href={`/catalog/${savedProductId}`}
            className="block bg-blue-600 text-white text-center py-4 rounded-2xl text-lg font-semibold"
          >
            Ver producto
          </a>
          <button
            onClick={() => {
              setPhotos([]); setTitle(""); setSelectedSizes(["M"]); setPrice("");
              setStock("1"); setDescription(""); setAiTitle(""); setAiDesc("");
              setSavedProductId(null); setPreview(null); setStep("form");
            }}
            className="bg-gray-100 text-gray-700 py-4 rounded-2xl text-lg font-semibold"
          >
            Agregar otro
          </button>
        </div>
      </div>
    );
  }

  if (step === "saving") {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-gray-600">Guardando producto...</p>
      </div>
    );
  }

  // ── Vista previa ──
  if (step === "preview") {
    return (
      <div className="min-h-screen bg-gray-50 pb-8">
        <div className="bg-white border-b border-gray-200 px-4 py-4 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => setStep("form")} className="text-blue-600 text-lg">← Editar</button>
          <h1 className="font-bold text-gray-900 flex-1 text-center">Vista previa</h1>
        </div>

        <div className="p-4 space-y-4">
          {photos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto">
              {photos.map((p) => (
                <img key={p.id} src={p.previewUrl} className="w-24 h-24 object-cover rounded-xl flex-shrink-0" />
              ))}
            </div>
          )}

          <div className="bg-white rounded-2xl p-4 space-y-3">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Nombre</p>
              {generatingAI ? (
                <p className="text-gray-400 text-sm animate-pulse">Generando con IA...</p>
              ) : (
                <p className="text-gray-400 text-sm">
                  {aiTitle ? (
                    <input
                      className="w-full font-semibold text-gray-900 border-b border-blue-200 focus:outline-none pb-1 bg-transparent"
                      value={aiTitle}
                      onChange={(e) => setAiTitle(e.target.value)}
                    />
                  ) : (
                    <span className="font-semibold text-gray-900">{title}</span>
                  )}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide">Descripción</p>
              {aiDesc ? (
                <textarea
                  className="w-full text-sm text-gray-700 border-b border-blue-200 focus:outline-none pb-1 bg-transparent resize-none"
                  rows={3}
                  value={aiDesc}
                  onChange={(e) => setAiDesc(e.target.value)}
                />
              ) : (
                <p className="text-sm text-gray-700">{description || "(sin descripción)"}</p>
              )}
            </div>
            <div className="flex gap-6">
              <div>
                <p className="text-xs text-gray-400">Precio</p>
                <p className="font-bold text-blue-600 text-lg">${price} MXN</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">Tallas</p>
                <p className="font-semibold text-gray-800">{selectedSizes.join(", ")}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">Stock</p>
                <p className="font-semibold text-gray-800">{stock}</p>
              </div>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">{error}</div>
          )}

          <label className="flex items-center gap-3 bg-white rounded-2xl p-4">
            <input
              type="checkbox"
              checked={offerSave}
              onChange={(e) => setOfferSave(e.target.checked)}
              className="w-5 h-5 accent-blue-600"
            />
            <span className="text-sm text-gray-700">
              Descargar fotos al dispositivo al guardar
              <span className="block text-xs text-gray-400">(las fotos se guardan en Descargas)</span>
            </span>
          </label>

          <button
            onClick={handleSave}
            className="w-full bg-black text-white py-5 rounded-2xl text-lg font-bold"
          >
            Guardar producto →
          </button>
        </div>
      </div>
    );
  }

  // ── Formulario principal ──
  return (
    <div className="min-h-screen bg-gray-50 pb-8">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-4 flex items-center gap-3 sticky top-0 z-10">
        <Link href="/catalog" className="text-blue-600 text-lg">←</Link>
        <div>
          <h1 className="font-bold text-gray-900">Nuevo producto</h1>
          <p className="text-xs text-gray-400">Disfraces Mary</p>
        </div>
      </div>

      <div className="p-4 space-y-5">

        {/* ── Fotografías ── */}
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">Fotografías</p>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />

          {photos.length === 0 ? (
            <div className="bg-white rounded-2xl border-2 border-dashed border-gray-200 p-8 text-center">
              <div className="text-4xl mb-3">📷</div>
              <p className="text-sm text-gray-500 mb-4">Toma fotos o elige de la galería</p>
              <div className="flex gap-3 justify-center">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="bg-black text-white px-5 py-3 rounded-xl font-semibold text-sm flex items-center gap-2"
                >
                  <span>📷</span> Cámara
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="bg-gray-100 text-gray-700 px-5 py-3 rounded-xl font-semibold text-sm flex items-center gap-2"
                >
                  <span>🖼️</span> Galería
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {photos.map((p, idx) => (
                  <div key={p.id} className="relative flex-shrink-0">
                    <img
                      src={p.previewUrl}
                      alt={`Foto ${idx + 1}`}
                      className={cls(
                        "w-24 h-24 object-cover rounded-xl",
                        idx === 0 ? "ring-2 ring-blue-500" : "ring-1 ring-gray-200"
                      )}
                    />
                    {idx === 0 && (
                      <span className="absolute top-1 left-1 bg-blue-500 text-white text-[9px] px-1 rounded">
                        Portada
                      </span>
                    )}
                    <span className="absolute bottom-1 right-1 bg-black/50 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <button
                      onClick={() => removePhoto(p.id)}
                      className="absolute -top-2 -right-2 bg-red-500 text-white w-5 h-5 rounded-full text-xs flex items-center justify-center"
                    >✕</button>
                    <div className="flex gap-1 mt-1">
                      <button
                        onClick={() => movePhoto(p.id, -1)}
                        disabled={idx === 0}
                        className="flex-1 bg-gray-100 rounded text-xs py-0.5 disabled:opacity-30"
                      >←</button>
                      <button
                        onClick={() => movePhoto(p.id, 1)}
                        disabled={idx === photos.length - 1}
                        className="flex-1 bg-gray-100 rounded text-xs py-0.5 disabled:opacity-30"
                      >→</button>
                    </div>
                  </div>
                ))}
                <button
                  onClick={() => galleryInputRef.current?.click()}
                  className="w-24 h-24 bg-gray-100 rounded-xl flex flex-col items-center justify-center text-gray-400 flex-shrink-0"
                >
                  <span className="text-2xl">+</span>
                  <span className="text-xs">Agregar</span>
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex-1 bg-gray-100 text-gray-700 py-2.5 rounded-xl text-sm font-medium"
                >
                  📷 Cámara
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex-1 bg-gray-100 text-gray-700 py-2.5 rounded-xl text-sm font-medium"
                >
                  🖼️ Galería
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Nombre ── */}
        <div>
          <label className="text-sm font-semibold text-gray-700 block mb-2">
            Nombre del disfraz *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Disfraz de Catrina"
            className="w-full border border-gray-200 rounded-2xl px-4 py-4 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            autoComplete="off"
          />
        </div>

        {/* ── Público ── */}
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">¿Para quién es?</p>
          <div className="flex gap-2">
            {(["baby", "child", "adult"] as Audience[]).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => handleAudienceChange(a)}
                className={cls(
                  "flex-1 py-3 rounded-2xl text-sm font-semibold transition-colors",
                  audience === a
                    ? "bg-black text-white"
                    : "bg-white border border-gray-200 text-gray-700"
                )}
              >
                {AUDIENCE_LABELS[a]}
              </button>
            ))}
          </div>
        </div>

        {/* ── Tallas ── */}
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">Tallas disponibles *</p>
          <div className="flex flex-wrap gap-2">
            {AUDIENCE_SIZES[audience].map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => toggleSize(size)}
                className={cls(
                  "px-4 py-2.5 rounded-2xl text-sm font-semibold transition-colors min-w-[52px]",
                  selectedSizes.includes(size)
                    ? "bg-black text-white"
                    : "bg-white border border-gray-200 text-gray-700"
                )}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        {/* ── Precio + stock ── */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">
              Precio (MXN) *
            </label>
            <input
              type="number"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="399"
              min="1"
              className="w-full border border-gray-200 rounded-2xl px-4 py-4 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">
              Cantidad
            </label>
            <input
              type="number"
              inputMode="numeric"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              min="0"
              className="w-full border border-gray-200 rounded-2xl px-4 py-4 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* ── Condición ── */}
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">Condición</p>
          <div className="flex gap-2">
            {(["new", "used"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCondition(c)}
                className={cls(
                  "flex-1 py-3 rounded-2xl text-sm font-semibold",
                  condition === c
                    ? "bg-black text-white"
                    : "bg-white border border-gray-200 text-gray-700"
                )}
              >
                {c === "new" ? "Nuevo" : "Usado"}
              </button>
            ))}
          </div>
        </div>

        {/* ── Descripción ── */}
        <div>
          <label className="text-sm font-semibold text-gray-700 block mb-2">
            Descripción <span className="text-gray-400 font-normal">(opcional)</span>
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalles del disfraz, materiales, incluye..."
            rows={3}
            className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
        </div>

        {/* ── Error ── */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* ── Botón continuar ── */}
        <button
          type="button"
          onClick={handleContinue}
          className="w-full bg-black text-white py-5 rounded-2xl text-lg font-bold"
        >
          Continuar con el producto →
        </button>

        <p className="text-xs text-center text-gray-400">
          Se guardará como borrador. Podrás editarlo antes de publicar.
        </p>
      </div>
    </div>
  );
}
