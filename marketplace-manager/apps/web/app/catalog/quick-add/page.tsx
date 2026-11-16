"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import Link from "next/link";
import { buildSkuPreview, generateTags, detectSeason } from "@/lib/tags";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface PhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

type Audience = "baby" | "child" | "adult";
type Step = "photos" | "data" | "content" | "review" | "saving" | "done";
type GenState = "idle" | "loading" | "done" | "error";

const SEASONS = ["General", "Halloween", "Navidad", "Carnaval", "Primavera", "Verano"];

const AUDIENCE_SIZES: Record<Audience, string[]> = {
  baby: ["0-6m", "6-12m", "12-18m", "18-24m", "Única"],
  child: ["2", "3", "4", "5", "6", "7", "8", "10", "12", "14", "Única"],
  adult: ["XS", "S", "M", "L", "XL", "XXL", "Única"],
};

const AUDIENCE_LABELS: Record<Audience, string> = {
  baby: "Bebé",
  child: "Niño/a",
  adult: "Adulto",
};

const STEP_KEYS: Step[] = ["photos", "data", "content", "review"];
const STEP_LABELS = ["Fotos", "Datos", "IA y SKU", "Revisar"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function cls(...args: (string | false | undefined | null)[]) {
  return args.filter(Boolean).join(" ");
}

// ─── Stepper ──────────────────────────────────────────────────────────────────

function Stepper({ current }: { current: Step }) {
  const idx = STEP_KEYS.indexOf(current);
  return (
    <div className="flex items-center px-4 py-3 gap-1">
      {STEP_KEYS.map((key, i) => (
        <div key={key} className="flex items-center gap-1 flex-shrink-0">
          <div
            className={cls(
              "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0",
              i < idx
                ? "bg-green-500 text-white"
                : i === idx
                ? "bg-blue-500 text-white ring-4 ring-blue-100"
                : "bg-gray-700 text-gray-400"
            )}
          >
            {i < idx ? "✓" : i + 1}
          </div>
          <span
            className={cls(
              "text-xs whitespace-nowrap",
              i === idx ? "font-semibold text-blue-300" : i < idx ? "text-green-400" : "text-gray-500"
            )}
          >
            {STEP_LABELS[i]}
          </span>
          {i < STEP_KEYS.length - 1 && (
            <div className={cls("h-px flex-1 min-w-[8px] mx-1", i < idx ? "bg-green-400" : "bg-gray-600")} />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Header ───────────────────────────────────────────────────────────────────

function Header({ current }: { current: Step }) {
  return (
    <div className="bg-gray-900 text-white sticky top-0 z-20">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">🛍️</span>
          <div>
            <p className="font-bold text-sm leading-tight">Disfraces Mary</p>
            <p className="text-xs text-gray-400">Marketplace Manager</p>
          </div>
        </div>
        <Link href="/catalog" className="text-xs bg-gray-700 px-3 py-1.5 rounded-lg text-gray-200">
          Alta rápida
        </Link>
      </div>
      <div className="px-4 pb-1">
        <p className="text-xs text-gray-400">REGISTRAR PRODUCTO</p>
        <p className="text-xl font-bold">Nuevo disfraz</p>
      </div>
      <Stepper current={current} />
    </div>
  );
}

// ─── Indicador de estado de generación ────────────────────────────────────────

function StateIcon({ state }: { state: GenState }) {
  if (state === "loading") return <span className="inline-block w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />;
  if (state === "done") return <span className="text-green-500 text-sm">✅</span>;
  if (state === "error") return <span className="text-red-500 text-sm">❌</span>;
  return null;
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function QuickAddPage() {
  // ── Fotos ──
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [offerSave, setOfferSave] = useState(true);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  // ── Datos ──
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState<Audience>("adult");
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("1");
  const [condition, setCondition] = useState<"new" | "used">("new");
  const [season, setSeason] = useState("General");
  const [seasonManual, setSeasonManual] = useState(false);

  // ── Opciones de generación (checkboxes) ──
  const [genDesc, setGenDesc] = useState(true);
  const [genTags, setGenTags] = useState(true);
  const [genSku, setGenSku] = useState(true);

  // ── Estados de generación ──
  const [descState, setDescState] = useState<GenState>("idle");
  const [tagsState, setTagsState] = useState<GenState>("idle");
  const [skuState, setSkuState] = useState<GenState>("idle");

  // ── Resultados (editables) ──
  const [aiTitle, setAiTitle] = useState("");
  const [aiDesc, setAiDesc] = useState("");
  const [aiTags, setAiTags] = useState("");
  const [aiSku, setAiSku] = useState("");

  // ── Rastrea si el usuario editó un campo generado ──
  const [aiTitleEdited, setAiTitleEdited] = useState(false);
  const [aiDescEdited, setAiDescEdited] = useState(false);
  const [aiTagsEdited, setAiTagsEdited] = useState(false);
  const [aiSkuEdited, setAiSkuEdited] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState(false);

  // ── App state ──
  const [step, setStep] = useState<Step>("photos");
  const [error, setError] = useState<string | null>(null);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);
  const [savedSku, setSavedSku] = useState<string | null>(null);

  // Auto-detectar temporada desde el título (solo si no fue cambiada manualmente)
  useEffect(() => {
    if (!seasonManual && title.trim()) {
      setSeason(detectSeason(title));
    }
  }, [title, seasonManual]);

  // ─── Gestión de fotos ──────────────────────────────────────────────────────

  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const newPhotos: PhotoItem[] = Array.from(files).map((f) => ({
      id: `${Date.now()}-${Math.random()}`,
      file: f,
      previewUrl: URL.createObjectURL(f),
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

  // ─── Datos ────────────────────────────────────────────────────────────────

  function toggleSize(size: string) {
    setSelectedSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  }

  function validateData(): string | null {
    if (!title.trim()) return "Escribe el nombre del disfraz";
    if (selectedSizes.length === 0) return "Selecciona al menos una talla";
    return null;
  }

  // ─── Generación de contenido ──────────────────────────────────────────────

  async function handleGenerate() {
    const anyEdited =
      (aiTitleEdited || aiDescEdited) && genDesc ||
      aiTagsEdited && genTags ||
      aiSkuEdited && genSku;

    if (anyEdited && generated) {
      if (!window.confirm("¿Regenerar? Los cambios manuales en los campos marcados se perderán.")) return;
    }

    setGenerating(true);
    setError(null);
    setAiTitleEdited(false);
    setAiDescEdited(false);
    setAiTagsEdited(false);
    setAiSkuEdited(false);

    const tasks: Promise<void>[] = [];

    if (genDesc) {
      setDescState("loading");
      tasks.push(
        fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: "quick-add",
            title,
            category: "Disfraces",
            price: parseFloat(price) || 0,
            description: "",
            sizes: selectedSizes.join(", "),
          }),
        })
          .then(async (res) => {
            if (res.ok) {
              const d = await res.json();
              setAiTitle(d.title ?? "");
              setAiDesc(d.description ?? "");
              setDescState("done");
            } else {
              setDescState("error");
            }
          })
          .catch(() => setDescState("error"))
      );
    }

    if (genTags) {
      setTagsState("loading");
      tasks.push(
        Promise.resolve().then(() => {
          const tags = generateTags(title, "Disfraces", audience, selectedSizes);
          setAiTags(tags.join(", "));
          setTagsState("done");
        })
      );
    }

    if (genSku) {
      setSkuState("loading");
      const skuBase = buildSkuPreview(title, "", "Disfraces", season).toUpperCase();
      tasks.push(
        fetch(`/api/quick-add?sku=${encodeURIComponent(skuBase)}`)
          .then(async (res) => {
            if (res.ok) {
              const d = await res.json();
              setAiSku(d.available ? skuBase : `${skuBase}-N`);
            } else {
              setAiSku(skuBase);
            }
            setSkuState("done");
          })
          .catch(() => {
            setAiSku(skuBase);
            setSkuState("error");
          })
      );
    }

    await Promise.all(tasks);
    setGenerating(false);
    setGenerated(true);
  }

  // ─── Guardado ─────────────────────────────────────────────────────────────

  async function handleSave() {
    setStep("saving");
    setError(null);
    try {
      const res = await fetch("/api/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: aiTitle || title,
          audience,
          sizes: selectedSizes,
          price: parseFloat(price) || 0,
          stock: parseInt(stock) || 1,
          condition,
          description: aiDesc,
          tags: aiTags,
          sku: aiSku || undefined,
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
      setSavedSku(created.sku);

      if (photos.length > 0) {
        const form = new FormData();
        photos.forEach((p) => form.append("files", p.file));
        await fetch(`/api/products/${created.productId}/images`, {
          method: "POST",
          body: form,
        }).catch(() => {});
      }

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
      setStep("review");
    }
  }

  function resetAll() {
    setPhotos([]);
    setTitle("");
    setSelectedSizes([]);
    setPrice("");
    setStock("1");
    setSeason("General");
    setSeasonManual(false);
    setAiTitle("");
    setAiDesc("");
    setAiTags("");
    setAiSku("");
    setGenerated(false);
    setGenDesc(true);
    setGenTags(true);
    setGenSku(true);
    setDescState("idle");
    setTagsState("idle");
    setSkuState("idle");
    setError(null);
    setSavedProductId(null);
    setSavedSku(null);
  }

  // ─── Validación para paso de revisión ─────────────────────────────────────

  const priceNum = parseFloat(price) || 0;
  const validations = [
    { label: "Nombre del producto", ok: title.trim().length > 0, required: true },
    { label: "Talla seleccionada", ok: selectedSizes.length > 0, required: true },
    { label: "Precio válido", ok: priceNum > 0, required: false },
    { label: "Al menos una fotografía", ok: photos.length > 0, required: false },
    { label: "Existencias disponibles", ok: parseInt(stock) > 0, required: false },
    { label: "SKU informado (unicidad pendiente)", ok: Boolean(aiSku), required: false },
  ];
  const canSave = validations.filter((v) => v.required).every((v) => v.ok);

  // ─── PASO: done ───────────────────────────────────────────────────────────

  if (step === "done" && savedProductId) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 gap-5 text-center">
        <div className="text-6xl">✅</div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">¡Producto guardado!</h1>
          <p className="text-sm text-gray-500 mt-1 font-mono">{savedSku}</p>
          <p className="text-sm text-yellow-700 bg-yellow-50 rounded-xl p-3 mt-3">
            Guardado como <strong>borrador</strong>. Ábrelo en el catálogo para publicar.
          </p>
          {offerSave && photos.length > 0 && (
            <p className="text-xs text-gray-400 mt-2">
              Las fotos se descargaron. Si no aparecen en Galería, búscalas en Descargas.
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
            onClick={() => { resetAll(); setStep("photos"); }}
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

  // ─── PASO 1: Fotos ────────────────────────────────────────────────────────

  if (step === "photos") {
    return (
      <div className="min-h-screen bg-gray-50 pb-10">
        <Header current="photos" />
        <div className="p-4 space-y-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Fotografías del producto</h2>
            <p className="text-sm text-blue-600 mt-1">
              Toma fotografías con tu celular o selecciona las que ya tengas guardadas.
            </p>
          </div>

          <input ref={cameraRef} type="file" accept="image/*" capture="environment" multiple className="hidden"
            onChange={(e) => addFiles(e.target.files)} />
          <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden"
            onChange={(e) => addFiles(e.target.files)} />

          {photos.length === 0 ? (
            <div className="bg-white rounded-2xl border-2 border-dashed border-gray-200 py-16 flex flex-col items-center gap-3">
              <div className="text-5xl text-gray-300">📷</div>
              <p className="font-semibold text-gray-700">Sin fotografías</p>
              <p className="text-sm text-gray-400 text-center">
                Agrega una vista de frente, espalda y detalles del disfraz.
              </p>
            </div>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {photos.map((p, idx) => (
                <div key={p.id} className="relative flex-shrink-0">
                  <img src={p.previewUrl} alt=""
                    className={cls("w-24 h-24 object-cover rounded-xl",
                      idx === 0 ? "ring-2 ring-blue-500" : "ring-1 ring-gray-200")} />
                  {idx === 0 && (
                    <span className="absolute top-1 left-1 bg-blue-500 text-white text-[9px] px-1 rounded">Portada</span>
                  )}
                  <button onClick={() => removePhoto(p.id)}
                    className="absolute -top-1 -right-1 bg-red-500 text-white w-5 h-5 rounded-full text-xs flex items-center justify-center">
                    ✕
                  </button>
                  <div className="flex gap-1 mt-1">
                    <button onClick={() => movePhoto(p.id, -1)} disabled={idx === 0}
                      className="flex-1 bg-gray-100 rounded text-xs py-0.5 disabled:opacity-30">←</button>
                    <button onClick={() => movePhoto(p.id, 1)} disabled={idx === photos.length - 1}
                      className="flex-1 bg-gray-100 rounded text-xs py-0.5 disabled:opacity-30">→</button>
                  </div>
                </div>
              ))}
              <button onClick={() => galleryRef.current?.click()}
                className="w-24 h-24 bg-gray-100 rounded-xl flex flex-col items-center justify-center text-gray-400 flex-shrink-0">
                <span className="text-2xl">+</span>
                <span className="text-xs">Agregar</span>
              </button>
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={() => cameraRef.current?.click()}
              className="flex-1 bg-white border border-gray-200 py-4 rounded-2xl flex flex-col items-center gap-1">
              <span className="text-xl">📷</span>
              <span className="text-sm font-semibold text-gray-800">Tomar foto</span>
              <span className="text-xs text-gray-400">Cámara del celular</span>
            </button>
            <button onClick={() => galleryRef.current?.click()}
              className="flex-1 bg-white border border-gray-200 py-4 rounded-2xl flex flex-col items-center gap-1">
              <span className="text-xl">🖼️</span>
              <span className="text-sm font-semibold text-gray-800">Galería</span>
              <span className="text-xs text-gray-400">Elegir archivos</span>
            </button>
          </div>

          <label className="flex items-start gap-3 bg-white rounded-2xl p-4 border border-gray-100 cursor-pointer">
            <input type="checkbox" checked={offerSave} onChange={(e) => setOfferSave(e.target.checked)}
              className="mt-0.5 w-5 h-5 accent-gray-900 flex-shrink-0" />
            <div>
              <p className="font-semibold text-sm text-gray-900">
                Guardar también las fotos en mi dispositivo
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Solicitar guardar una copia local sin tomar nuevamente la fotografía.
              </p>
            </div>
          </label>

          <button onClick={() => setStep("data")}
            className="w-full bg-gray-900 text-white py-5 rounded-2xl text-lg font-bold">
            Continuar →
          </button>
        </div>
      </div>
    );
  }

  // ─── PASO 2: Datos ────────────────────────────────────────────────────────

  if (step === "data") {
    return (
      <div className="min-h-screen bg-gray-50 pb-10">
        <Header current="data" />
        <div className="p-4 space-y-5">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Datos del disfraz</h2>
            <p className="text-sm text-blue-600 mt-1">
              Completa la información básica. El precio puede quedar pendiente si guardas un borrador.
            </p>
          </div>

          {/* Nombre */}
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">Nombre del producto *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Disfraz de Catrina"
              className="w-full border border-gray-200 rounded-2xl px-4 py-4 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              autoComplete="off"
            />
          </div>

          {/* Público */}
          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">¿Para quién es?</p>
            <div className="flex gap-2">
              {(["baby", "child", "adult"] as Audience[]).map((a) => (
                <label key={a} className="flex-1 cursor-pointer">
                  <input type="radio" name="audience" value={a} checked={audience === a}
                    onChange={() => { setAudience(a); setSelectedSizes([]); }} className="sr-only" />
                  <div className={cls(
                    "py-3 rounded-2xl text-sm font-semibold text-center transition-colors",
                    audience === a ? "bg-gray-900 text-white" : "bg-white border border-gray-200 text-gray-700"
                  )}>
                    {AUDIENCE_LABELS[a]}
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Tallas */}
          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Tallas disponibles *</p>
            <div className="flex flex-wrap gap-2">
              {AUDIENCE_SIZES[audience].map((size) => (
                <button key={size} type="button" onClick={() => toggleSize(size)}
                  className={cls(
                    "px-4 py-2.5 rounded-2xl text-sm font-semibold transition-colors min-w-[52px]",
                    selectedSizes.includes(size)
                      ? "bg-gray-900 text-white"
                      : "bg-white border border-gray-200 text-gray-700"
                  )}>
                  {size}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-2">
              Selecciona una o varias tallas. En la versión real podrán tener precio y existencias independientes.
            </p>
          </div>

          {/* Precio + Existencias */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-2">Precio (MXN)</label>
              <input
                type="number"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Pendiente"
                min="0"
                className="w-full border border-gray-200 rounded-2xl px-4 py-4 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-700 block mb-2">Existencias *</label>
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

          {!price && (
            <div className="bg-blue-50 rounded-xl p-3 -mt-3 flex gap-2">
              <span className="text-blue-500 flex-shrink-0">ℹ️</span>
              <p className="text-xs text-blue-700">
                El precio es obligatorio para publicar, pero puedes registrar el disfraz como borrador.
              </p>
            </div>
          )}

          {/* Temporada */}
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">Temporada</label>
            <div className="relative">
              <select
                value={season}
                onChange={(e) => { setSeason(e.target.value); setSeasonManual(true); }}
                className="w-full border border-gray-200 rounded-2xl px-4 py-4 text-base bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none pr-10"
              >
                {SEASONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">▾</span>
            </div>
          </div>

          {/* Condición */}
          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Condición</p>
            <div className="flex gap-2">
              {(["new", "used"] as const).map((c) => (
                <label key={c} className="flex-1 cursor-pointer">
                  <input type="radio" name="condition" value={c} checked={condition === c}
                    onChange={() => setCondition(c)} className="sr-only" />
                  <div className={cls(
                    "py-3 rounded-2xl text-sm font-semibold text-center",
                    condition === c ? "bg-gray-900 text-white" : "bg-white border border-gray-200 text-gray-700"
                  )}>
                    {c === "new" ? "Nuevo" : "Usado"}
                  </div>
                </label>
              ))}
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">{error}</div>
          )}

          <button
            onClick={() => {
              const err = validateData();
              if (err) { setError(err); return; }
              setError(null);
              setStep("content");
            }}
            className="w-full bg-gray-900 text-white py-5 rounded-2xl text-lg font-bold"
          >
            Continuar →
          </button>
          <button onClick={() => setStep("photos")} className="w-full text-gray-500 py-2 text-sm">
            ← Volver a Fotos
          </button>
        </div>
      </div>
    );
  }

  // ─── PASO 3: Contenido ────────────────────────────────────────────────────

  if (step === "content") {
    const noneChecked = !genDesc && !genTags && !genSku;

    // Muestra sección si: checkbox desmarcado (manual) O ya se inició generación
    const showDesc = !genDesc || descState !== "idle";
    const showTags = !genTags || tagsState !== "idle";
    const showSku = !genSku || skuState !== "idle";

    return (
      <div className="min-h-screen bg-gray-50 pb-10">
        <Header current="content" />
        <div className="p-4 space-y-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Generación de contenido</h2>
            <p className="text-sm text-blue-600 mt-1">
              Decide qué campos quieres que se generen automáticamente. Puedes editar todos los resultados.
            </p>
          </div>

          {/* Resumen del producto */}
          <div className="bg-white rounded-2xl p-4 border border-gray-100">
            <p className="font-semibold text-gray-900">{title || "Sin nombre"}</p>
            <p className="text-sm text-blue-500 mt-1">
              {AUDIENCE_LABELS[audience]} · {selectedSizes.join(", ") || "—"} · {price ? `$${price} MXN` : "Precio pendiente"}
            </p>
          </div>

          {/* Checkboxes */}
          <div className="bg-white rounded-2xl divide-y divide-gray-100 border border-gray-100">
            {[
              {
                key: "desc" as const,
                checked: genDesc,
                setChecked: setGenDesc,
                label: "Agregar descripción con IA",
                sub: "Claude Haiku genera una descripción comercial usando los datos del producto.",
                state: descState,
              },
              {
                key: "tags" as const,
                checked: genTags,
                setChecked: setGenTags,
                label: "Generar etiquetas del producto automáticamente",
                sub: "Palabras clave relevantes para el anuncio de Marketplace.",
                state: tagsState,
              },
              {
                key: "sku" as const,
                checked: genSku,
                setChecked: setGenSku,
                label: "Generar SKU automáticamente",
                sub: "Utiliza el esquema PalabraClave-Temporada-Año.",
                state: skuState,
              },
            ].map(({ key, checked, setChecked, label, sub, state }) => (
              <label key={key} className="flex items-start gap-3 p-4 cursor-pointer select-none">
                <div className={cls(
                  "w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center mt-0.5",
                  checked ? "bg-gray-900" : "border-2 border-gray-300"
                )}>
                  {checked && <span className="text-white text-xs font-bold">✓</span>}
                </div>
                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="sr-only" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-gray-900">{label}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
                </div>
                <StateIcon state={state} />
              </label>
            ))}
          </div>

          {/* Botón generar */}
          <button
            onClick={handleGenerate}
            disabled={generating || noneChecked}
            className="w-full bg-gray-900 text-white py-4 rounded-2xl text-base font-bold disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {generating ? (
              <>
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />
                Generando...
              </>
            ) : (
              <>✦ {generated ? "Regenerar contenido" : "Generar contenido seleccionado"}</>
            )}
          </button>

          {noneChecked && (
            <p className="text-xs text-center text-gray-400">
              Desmarca todas las opciones solo si prefieres rellenar los campos manualmente.
            </p>
          )}

          {/* Resultados / campos manuales */}
          {(showDesc || showTags || showSku) && (
            <div className="space-y-4">
              {/* Título para Marketplace */}
              {showDesc && (
                <>
                  <div>
                    <label className="text-sm font-semibold text-gray-700 block mb-2 flex items-center gap-2">
                      Título para Marketplace
                      {genDesc && <StateIcon state={descState} />}
                      {!genDesc && <span className="text-gray-400 font-normal text-xs">(manual)</span>}
                    </label>
                    {descState === "loading" ? (
                      <div className="h-12 bg-gray-100 rounded-2xl animate-pulse" />
                    ) : (
                      <input
                        type="text"
                        value={aiTitle}
                        onChange={(e) => { setAiTitle(e.target.value); setAiTitleEdited(true); }}
                        placeholder={genDesc ? "" : "Título del anuncio en Facebook..."}
                        className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>

                  {/* Descripción */}
                  <div>
                    <label className="text-sm font-semibold text-gray-700 block mb-2 flex items-center gap-2">
                      Descripción
                      {descState === "error" && (
                        <span className="text-red-500 text-xs">Error — edita manualmente</span>
                      )}
                    </label>
                    {descState === "loading" ? (
                      <div className="h-24 bg-gray-100 rounded-2xl animate-pulse" />
                    ) : (
                      <textarea
                        value={aiDesc}
                        onChange={(e) => { setAiDesc(e.target.value); setAiDescEdited(true); }}
                        rows={4}
                        placeholder={genDesc ? (descState === "error" ? "Escribe la descripción..." : "") : "Escribe la descripción..."}
                        className={cls(
                          "w-full border rounded-2xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none",
                          descState === "error" ? "border-red-200" : "border-gray-200"
                        )}
                      />
                    )}
                  </div>
                </>
              )}

              {/* Etiquetas */}
              {showTags && (
                <div>
                  <label className="text-sm font-semibold text-gray-700 block mb-2 flex items-center gap-2">
                    Etiquetas del producto
                    {genTags && <StateIcon state={tagsState} />}
                    {!genTags && <span className="text-gray-400 font-normal text-xs">(manual)</span>}
                  </label>
                  {tagsState === "loading" ? (
                    <div className="h-12 bg-gray-100 rounded-2xl animate-pulse" />
                  ) : (
                    <input
                      type="text"
                      value={aiTags}
                      onChange={(e) => { setAiTags(e.target.value); setAiTagsEdited(true); }}
                      placeholder="disfraz, halloween, adulto..."
                      className="w-full border border-gray-200 rounded-2xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  )}
                  <p className="text-xs text-gray-400 mt-1">
                    Separa las etiquetas mediante comas. La extensión las adaptará a los campos disponibles.
                  </p>
                </div>
              )}

              {/* SKU */}
              {showSku && (
                <div>
                  <label className="text-sm font-semibold text-gray-700 block mb-2 flex items-center gap-2">
                    SKU propuesto
                    {genSku && <StateIcon state={skuState} />}
                    {!genSku && <span className="text-gray-400 font-normal text-xs">(manual)</span>}
                  </label>
                  {skuState === "loading" ? (
                    <div className="h-12 bg-gray-100 rounded-2xl animate-pulse" />
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={aiSku}
                        onChange={(e) => { setAiSku(e.target.value.toUpperCase()); setAiSkuEdited(true); }}
                        placeholder="NOMBRE-TEMPORADA-AÑO"
                        className="flex-1 border border-gray-200 rounded-2xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                      <button
                        onClick={() => aiSku && navigator.clipboard.writeText(aiSku)}
                        disabled={!aiSku}
                        className="bg-gray-100 px-3 rounded-2xl text-gray-500 text-sm disabled:opacity-40"
                        title="Copiar SKU"
                      >
                        📋
                      </button>
                    </div>
                  )}
                  <p className="text-xs text-gray-400 mt-1">
                    La aplicación verificará que el SKU sea único antes de guardarlo.
                  </p>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">{error}</div>
          )}

          <button
            onClick={() => setStep("review")}
            className="w-full bg-gray-900 text-white py-5 rounded-2xl text-lg font-bold"
          >
            Revisar producto →
          </button>
          <button onClick={() => setStep("data")} className="w-full text-gray-500 py-2 text-sm">
            ← Volver a Datos
          </button>
        </div>
      </div>
    );
  }

  // ─── PASO 4: Revisar ──────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 pb-10">
      <Header current="review" />
      <div className="p-4 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Revisar producto</h2>
          <p className="text-sm text-blue-600 mt-1">
            Comprueba todos los datos antes de guardar el borrador en tu catálogo.
          </p>
        </div>

        {/* Tarjeta de producto */}
        <div className="bg-white rounded-2xl overflow-hidden border border-gray-100">
          {photos.length > 0 ? (
            <img src={photos[0].previewUrl} alt="" className="w-full h-48 object-cover" />
          ) : (
            <div className="w-full h-32 bg-gray-100 flex flex-col items-center justify-center text-gray-300">
              <span className="text-4xl">🖼️</span>
              <span className="text-sm mt-1 text-gray-400">Fotografía pendiente</span>
            </div>
          )}
          <div className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs bg-yellow-100 text-yellow-700 font-semibold px-2 py-0.5 rounded-full">
                Borrador
              </span>
              <span className="text-xs text-gray-400">{photos.length} foto{photos.length !== 1 ? "s" : ""}</span>
            </div>
            <p className="font-bold text-gray-900 text-lg leading-tight">{aiTitle || title}</p>
            <p className={cls("text-xl font-bold mt-1", price ? "text-blue-600" : "text-gray-400")}>
              {price ? `$${price} MXN` : "Precio pendiente"}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              {AUDIENCE_LABELS[audience]} · {selectedSizes.join(", ")} · {condition === "new" ? "Nuevo" : "Usado"}
            </p>
            {aiDesc && (
              <p className="text-sm text-gray-600 mt-2 line-clamp-3">{aiDesc}</p>
            )}
            <div className="mt-3 pt-3 border-t border-gray-100 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-400">SKU</span>
                <span className="font-mono font-semibold text-gray-900">{aiSku || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Existencias</span>
                <span className="font-semibold text-blue-600">{stock}</span>
              </div>
              {aiTags && (
                <div className="flex justify-between gap-4">
                  <span className="text-gray-400 flex-shrink-0">Etiquetas</span>
                  <span className="text-gray-600 text-xs text-right truncate">{aiTags}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-400">Guardar copia de fotos</span>
                <span className="text-gray-600">{offerSave ? "Solicitado" : "No"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Checklist de validación */}
        <div className="bg-white rounded-2xl p-4 border border-gray-100">
          <p className="font-semibold text-gray-900 mb-3">Validación antes de publicar</p>
          <div className="space-y-2">
            {validations.map(({ label, ok, required }) => {
              const isWarn = !ok && !required;
              const isError = !ok && required;
              return (
                <div key={label} className="flex items-center gap-2 text-sm">
                  <span className="text-base flex-shrink-0">
                    {ok ? "✅" : isWarn ? "⚠️" : "❌"}
                  </span>
                  <span className={cls("text-gray-700", isError && "text-red-600 font-semibold")}>
                    {label}
                  </span>
                  {isWarn && <span className="text-yellow-500 text-xs">(pendiente)</span>}
                </div>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">{error}</div>
        )}

        <button
          onClick={handleSave}
          disabled={!canSave}
          className="w-full bg-gray-900 text-white py-5 rounded-2xl text-lg font-bold disabled:opacity-50 flex items-center justify-center gap-2"
        >
          💾 Guardar borrador
        </button>

        <div className="flex gap-3">
          <button onClick={() => setStep("content")}
            className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-2xl text-sm font-semibold">
            ← Atrás
          </button>
          <button
            onClick={() => { resetAll(); setStep("photos"); }}
            className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-2xl text-sm font-semibold"
          >
            ↺ Revisar desde inicio
          </button>
        </div>
      </div>
    </div>
  );
}
