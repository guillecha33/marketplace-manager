"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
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
              "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 transition-all",
              i < idx
                ? "bg-dm-gold text-dm-dark"
                : i === idx
                ? "bg-dm-gold text-dm-dark ring-4 ring-dm-gold/25"
                : "bg-dm-dark-2 text-dm-gold/40 border border-dm-gold/20"
            )}
          >
            {i < idx ? "✓" : i + 1}
          </div>
          <span
            className={cls(
              "text-xs whitespace-nowrap font-medium",
              i === idx
                ? "text-dm-gold"
                : i < idx
                ? "text-dm-gold/70"
                : "text-dm-gold/30"
            )}
          >
            {STEP_LABELS[i]}
          </span>
          {i < STEP_KEYS.length - 1 && (
            <div
              className={cls(
                "h-px flex-1 min-w-[8px] mx-1",
                i < idx ? "bg-dm-gold/50" : "bg-dm-gold/15"
              )}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Header de marca ──────────────────────────────────────────────────────────

function Header({ current }: { current: Step }) {
  return (
    <div className="bg-dm-dark text-white sticky top-0 z-20 shadow-lg shadow-dm-dark/50">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div className="flex items-center gap-3">
          {/* Monograma DM */}
          <div className="relative w-10 h-10 flex-shrink-0">
            <Image
              src="/logo-dm.png"
              alt="Disfraces Mary"
              fill
              className="object-contain"
              onError={() => {}}
            />
          </div>
          <div>
            <p
              className="font-bold text-sm leading-tight text-dm-gold"
              style={{ fontFamily: "Georgia, serif", letterSpacing: "0.02em" }}
            >
              Disfraces Mary
            </p>
            <p className="text-[10px] text-dm-gold/50 tracking-widest uppercase">
              Marketplace Manager
            </p>
          </div>
        </div>
        <Link
          href="/catalog"
          className="text-xs bg-dm-gold/15 border border-dm-gold/30 text-dm-gold px-3 py-1.5 rounded-lg hover:bg-dm-gold/25 transition-colors"
        >
          Alta rápida
        </Link>
      </div>
      {/* Línea decorativa dorada */}
      <div className="mx-4 h-px bg-gradient-to-r from-transparent via-dm-gold/40 to-transparent" />
      <div className="px-4 pt-2 pb-1">
        <p className="text-[10px] text-dm-gold/40 tracking-widest uppercase">
          Registrar producto
        </p>
        <p
          className="text-xl font-bold text-white"
          style={{ fontFamily: "Georgia, serif" }}
        >
          Nuevo disfraz
        </p>
      </div>
      <Stepper current={current} />
      {/* Línea inferior decorativa */}
      <div className="h-px bg-gradient-to-r from-transparent via-dm-gold/30 to-transparent" />
    </div>
  );
}

// ─── Indicador de estado de generación ────────────────────────────────────────

function StateIcon({ state }: { state: GenState }) {
  if (state === "loading")
    return (
      <span className="inline-block w-4 h-4 border-2 border-dm-gold/60 border-t-dm-gold rounded-full animate-spin flex-shrink-0" />
    );
  if (state === "done")
    return <span className="text-green-500 text-sm flex-shrink-0">✅</span>;
  if (state === "error")
    return <span className="text-red-500 text-sm flex-shrink-0">❌</span>;
  return null;
}

// ─── Botón primario dorado ─────────────────────────────────────────────────────

function GoldButton({
  onClick,
  disabled,
  children,
  className,
}: {
  onClick?: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cls(
        "w-full py-5 rounded-2xl text-lg font-bold transition-all",
        "bg-gradient-to-r from-dm-gold to-dm-gold-light text-dm-dark",
        "shadow-md shadow-dm-gold/20",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        "active:scale-[0.98]",
        className
      )}
    >
      {children}
    </button>
  );
}

// ─── Botón secundario ─────────────────────────────────────────────────────────

function BackButton({ onClick, label = "← Volver" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-dm-gold/60 py-2 text-sm hover:text-dm-gold transition-colors"
    >
      {label}
    </button>
  );
}

// ─── Card con borde dorado ────────────────────────────────────────────────────

function GoldCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cls(
        "bg-white rounded-2xl border border-dm-gold/20 shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}

// ─── Input con foco dorado ─────────────────────────────────────────────────────

const inputCls =
  "w-full border border-dm-gold/25 rounded-2xl px-4 py-4 text-base bg-white text-dm-dark focus:outline-none focus:ring-2 focus:ring-dm-gold/50 placeholder:text-gray-300";

const textareaCls =
  "w-full border border-dm-gold/25 rounded-2xl px-4 py-3 text-sm bg-white text-dm-dark focus:outline-none focus:ring-2 focus:ring-dm-gold/50 resize-none placeholder:text-gray-300";

// ─── Título de sección ────────────────────────────────────────────────────────

function SectionTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mb-1">
      <h2
        className="text-xl font-bold text-dm-dark"
        style={{ fontFamily: "Georgia, serif" }}
      >
        {title}
      </h2>
      {subtitle && (
        <p className="text-sm text-dm-gold mt-0.5">{subtitle}</p>
      )}
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function QuickAddPage() {
  // ── Fotos ──
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [offerSave, setOfferSave] = useState(true);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  // Rastrea todas las URLs creadas para limpiarlas al desmontar (pr-lessons: cleanup listeners)
  const createdUrlsRef = useRef<string[]>([]);

  // ── Datos ──
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState<Audience>("adult");
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("1");
  const [condition, setCondition] = useState<"new" | "used">("new");
  const [season, setSeason] = useState("General");
  const [seasonManual, setSeasonManual] = useState(false);

  // ── Opciones de generación ──
  const [genDesc, setGenDesc] = useState(true);
  const [genTags, setGenTags] = useState(true);
  const [genSku, setGenSku] = useState(true);

  // ── Estados de generación ──
  const [descState, setDescState] = useState<GenState>("idle");
  const [tagsState, setTagsState] = useState<GenState>("idle");
  const [skuState, setSkuState] = useState<GenState>("idle");

  // ── Resultados editables ──
  const [aiTitle, setAiTitle] = useState("");
  const [aiDesc, setAiDesc] = useState("");
  const [aiTags, setAiTags] = useState("");
  const [aiSku, setAiSku] = useState("");

  // ── Rastrea ediciones manuales (para confirmar antes de regenerar) ──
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

  // Limpieza de Object URLs al desmontar (pr-lessons: cleanup object URLs)
  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Auto-detectar temporada desde el título
  useEffect(() => {
    if (!seasonManual && title.trim()) {
      setSeason(detectSeason(title));
    }
  }, [title, seasonManual]);

  // ─── Gestión de fotos ──────────────────────────────────────────────────────

  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const newPhotos: PhotoItem[] = Array.from(files).map((f) => {
      const url = URL.createObjectURL(f);
      createdUrlsRef.current.push(url);
      return { id: `${Date.now()}-${Math.random()}`, file: f, previewUrl: url };
    });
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
      ((aiTitleEdited || aiDescEdited) && genDesc) ||
      (aiTagsEdited && genTags) ||
      (aiSkuEdited && genSku);

    if (anyEdited && generated) {
      if (
        !window.confirm(
          "¿Regenerar? Los cambios manuales en los campos marcados se perderán."
        )
      )
        return;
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
      const skuBase = buildSkuPreview(
        title,
        "",
        "Disfraces",
        season
      ).toUpperCase();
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

      const created = (await res.json()) as {
        productId: string;
        sku: string;
        title: string;
      };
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

  // ─── Validación para revisión ──────────────────────────────────────────────

  const priceNum = parseFloat(price) || 0;
  const validations = [
    { label: "Nombre del producto", ok: title.trim().length > 0, required: true },
    { label: "Talla seleccionada", ok: selectedSizes.length > 0, required: true },
    { label: "Precio válido", ok: priceNum > 0, required: false },
    { label: "Al menos una fotografía", ok: photos.length > 0, required: false },
    { label: "Existencias disponibles", ok: parseInt(stock) > 0, required: false },
    {
      label: "SKU informado (unicidad pendiente)",
      ok: Boolean(aiSku),
      required: false,
    },
  ];
  const canSave = validations.filter((v) => v.required).every((v) => v.ok);

  // ─── PASO: done ───────────────────────────────────────────────────────────

  if (step === "done" && savedProductId) {
    return (
      <div className="min-h-screen bg-dm-cream flex flex-col items-center justify-center p-6 gap-6 text-center">
        {/* Decoración superior */}
        <div className="flex flex-col items-center gap-3">
          <div className="w-20 h-20 rounded-full bg-dm-gold/10 border-2 border-dm-gold/30 flex items-center justify-center">
            <span className="text-4xl">✅</span>
          </div>
          <div className="h-px w-32 bg-gradient-to-r from-transparent via-dm-gold/40 to-transparent" />
        </div>
        <div>
          <h1
            className="text-2xl font-bold text-dm-dark"
            style={{ fontFamily: "Georgia, serif" }}
          >
            ¡Producto guardado!
          </h1>
          <p className="text-sm text-dm-gold/80 mt-1 font-mono tracking-wider">
            {savedSku}
          </p>
          <div className="mt-3 bg-dm-gold/10 border border-dm-gold/25 rounded-xl p-3">
            <p className="text-sm text-dm-dark/70">
              Guardado como{" "}
              <strong className="text-dm-gold">borrador</strong>. Ábrelo en el
              catálogo para publicar.
            </p>
          </div>
          {offerSave && photos.length > 0 && (
            <p className="text-xs text-dm-dark/40 mt-2">
              Las fotos se descargaron. Si no aparecen en Galería, búscalas en
              Descargas.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 w-full max-w-xs">
          <a
            href={`/catalog/${savedProductId}`}
            className="block bg-gradient-to-r from-dm-gold to-dm-gold-light text-dm-dark text-center py-4 rounded-2xl text-lg font-bold shadow-md shadow-dm-gold/20"
          >
            Ver producto
          </a>
          <button
            onClick={() => {
              resetAll();
              setStep("photos");
            }}
            className="bg-dm-dark text-dm-gold py-4 rounded-2xl text-lg font-semibold border border-dm-gold/20"
          >
            ✦ Agregar otro disfraz
          </button>
        </div>
      </div>
    );
  }

  if (step === "saving") {
    return (
      <div className="min-h-screen bg-dm-cream flex flex-col items-center justify-center gap-5">
        <div className="w-16 h-16 rounded-full border-4 border-dm-gold/20 border-t-dm-gold animate-spin" />
        <p
          className="text-dm-dark/60 font-medium"
          style={{ fontFamily: "Georgia, serif" }}
        >
          Guardando producto...
        </p>
        <div className="h-px w-24 bg-gradient-to-r from-transparent via-dm-gold/30 to-transparent" />
      </div>
    );
  }

  // ─── PASO 1: Fotos ────────────────────────────────────────────────────────

  if (step === "photos") {
    return (
      <div className="min-h-screen bg-dm-cream pb-10">
        <Header current="photos" />

        <div className="p-4 space-y-4">
          <SectionTitle
            title="Fotografías del producto"
            subtitle="Toma fotografías con tu celular o selecciona las que ya tengas guardadas."
          />

          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => addFiles(e.target.files)}
          />

          {photos.length === 0 ? (
            <GoldCard className="py-14 flex flex-col items-center gap-3">
              <div className="w-16 h-16 rounded-full bg-dm-gold/10 flex items-center justify-center border border-dm-gold/20">
                <span className="text-3xl text-dm-gold/50">📷</span>
              </div>
              <p className="font-semibold text-dm-dark">Sin fotografías</p>
              <p className="text-sm text-dm-dark/40 text-center px-6">
                Agrega una vista de frente, espalda y detalles del disfraz.
              </p>
            </GoldCard>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {photos.map((p, idx) => (
                <div key={p.id} className="relative flex-shrink-0">
                  <img
                    src={p.previewUrl}
                    alt=""
                    className={cls(
                      "w-24 h-24 object-cover rounded-xl",
                      idx === 0
                        ? "ring-2 ring-dm-gold"
                        : "ring-1 ring-dm-gold/20"
                    )}
                  />
                  {idx === 0 && (
                    <span className="absolute top-1 left-1 bg-dm-gold text-dm-dark text-[9px] px-1.5 rounded font-bold">
                      Portada
                    </span>
                  )}
                  <button
                    onClick={() => removePhoto(p.id)}
                    className="absolute -top-1 -right-1 bg-red-500 text-white w-5 h-5 rounded-full text-xs flex items-center justify-center"
                  >
                    ✕
                  </button>
                  <div className="flex gap-1 mt-1">
                    <button
                      onClick={() => movePhoto(p.id, -1)}
                      disabled={idx === 0}
                      className="flex-1 bg-dm-gold/10 rounded text-xs py-0.5 text-dm-dark disabled:opacity-30"
                    >
                      ←
                    </button>
                    <button
                      onClick={() => movePhoto(p.id, 1)}
                      disabled={idx === photos.length - 1}
                      className="flex-1 bg-dm-gold/10 rounded text-xs py-0.5 text-dm-dark disabled:opacity-30"
                    >
                      →
                    </button>
                  </div>
                </div>
              ))}
              <button
                onClick={() => galleryRef.current?.click()}
                className="w-24 h-24 bg-dm-gold/5 border border-dashed border-dm-gold/30 rounded-xl flex flex-col items-center justify-center text-dm-gold/50 flex-shrink-0"
              >
                <span className="text-2xl">+</span>
                <span className="text-xs">Agregar</span>
              </button>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => cameraRef.current?.click()}
              className="flex-1 bg-white border border-dm-gold/25 py-4 rounded-2xl flex flex-col items-center gap-1 shadow-sm"
            >
              <span className="text-2xl">📷</span>
              <span className="text-sm font-semibold text-dm-dark">
                Tomar foto
              </span>
              <span className="text-xs text-dm-dark/40">Cámara del celular</span>
            </button>
            <button
              onClick={() => galleryRef.current?.click()}
              className="flex-1 bg-white border border-dm-gold/25 py-4 rounded-2xl flex flex-col items-center gap-1 shadow-sm"
            >
              <span className="text-2xl">🖼️</span>
              <span className="text-sm font-semibold text-dm-dark">Galería</span>
              <span className="text-xs text-dm-dark/40">Elegir archivos</span>
            </button>
          </div>

          <label className="flex items-start gap-3 bg-white rounded-2xl p-4 border border-dm-gold/20 shadow-sm cursor-pointer">
            <div
              className={cls(
                "mt-0.5 w-6 h-6 rounded-lg flex-shrink-0 flex items-center justify-center border-2 transition-all",
                offerSave
                  ? "bg-dm-gold border-dm-gold"
                  : "border-dm-gold/30 bg-white"
              )}
              onClick={() => setOfferSave((v) => !v)}
            >
              {offerSave && (
                <span className="text-dm-dark text-xs font-bold">✓</span>
              )}
            </div>
            <input
              type="checkbox"
              checked={offerSave}
              onChange={(e) => setOfferSave(e.target.checked)}
              className="sr-only"
            />
            <div>
              <p className="font-semibold text-sm text-dm-dark">
                Guardar también las fotos en mi dispositivo
              </p>
              <p className="text-xs text-dm-dark/40 mt-0.5">
                Solicitar guardar una copia local sin tomar nuevamente la
                fotografía.
              </p>
            </div>
          </label>

          <GoldButton onClick={() => setStep("data")}>
            Continuar →
          </GoldButton>
        </div>
      </div>
    );
  }

  // ─── PASO 2: Datos ────────────────────────────────────────────────────────

  if (step === "data") {
    return (
      <div className="min-h-screen bg-dm-cream pb-10">
        <Header current="data" />
        <div className="p-4 space-y-5">
          <SectionTitle
            title="Datos del disfraz"
            subtitle="Completa la información básica. El precio puede quedar pendiente si guardas un borrador."
          />

          {/* Nombre */}
          <div>
            <label className="text-sm font-semibold text-dm-dark block mb-2">
              Nombre del producto{" "}
              <span className="text-dm-gold">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Disfraz de Catrina"
              className={inputCls}
              autoComplete="off"
            />
          </div>

          {/* Público */}
          <div>
            <p className="text-sm font-semibold text-dm-dark mb-2">
              ¿Para quién es?
            </p>
            <div className="flex gap-2">
              {(["baby", "child", "adult"] as Audience[]).map((a) => (
                <label key={a} className="flex-1 cursor-pointer">
                  <input
                    type="radio"
                    name="audience"
                    value={a}
                    checked={audience === a}
                    onChange={() => {
                      setAudience(a);
                      setSelectedSizes([]);
                    }}
                    className="sr-only"
                  />
                  <div
                    className={cls(
                      "py-3 rounded-2xl text-sm font-semibold text-center transition-all",
                      audience === a
                        ? "bg-dm-dark text-dm-gold border border-dm-gold/30"
                        : "bg-white border border-dm-gold/20 text-dm-dark"
                    )}
                  >
                    {AUDIENCE_LABELS[a]}
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Tallas */}
          <div>
            <p className="text-sm font-semibold text-dm-dark mb-2">
              Tallas disponibles <span className="text-dm-gold">*</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {AUDIENCE_SIZES[audience].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => toggleSize(size)}
                  className={cls(
                    "px-4 py-2.5 rounded-2xl text-sm font-semibold transition-all min-w-[52px]",
                    selectedSizes.includes(size)
                      ? "bg-dm-dark text-dm-gold border border-dm-gold/30"
                      : "bg-white border border-dm-gold/20 text-dm-dark"
                  )}
                >
                  {size}
                </button>
              ))}
            </div>
            <p className="text-xs text-dm-dark/40 mt-2">
              Selecciona una o varias tallas.
            </p>
          </div>

          {/* Precio + Existencias */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-dm-dark block mb-2">
                Precio (MXN)
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Pendiente"
                min="0"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-dm-dark block mb-2">
                Existencias <span className="text-dm-gold">*</span>
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                min="0"
                className={inputCls}
              />
            </div>
          </div>

          {!price && (
            <div className="bg-dm-gold/8 border border-dm-gold/20 rounded-xl p-3 -mt-3 flex gap-2">
              <span className="text-dm-gold flex-shrink-0">✦</span>
              <p className="text-xs text-dm-dark/60">
                El precio es obligatorio para publicar, pero puedes registrar el
                disfraz como borrador.
              </p>
            </div>
          )}

          {/* Temporada */}
          <div>
            <label className="text-sm font-semibold text-dm-dark block mb-2">
              Temporada
            </label>
            <div className="relative">
              <select
                value={season}
                onChange={(e) => {
                  setSeason(e.target.value);
                  setSeasonManual(true);
                }}
                className={cls(inputCls, "appearance-none pr-10 cursor-pointer")}
              >
                {SEASONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-dm-gold/60 pointer-events-none">
                ▾
              </span>
            </div>
          </div>

          {/* Condición */}
          <div>
            <p className="text-sm font-semibold text-dm-dark mb-2">
              Condición
            </p>
            <div className="flex gap-2">
              {(["new", "used"] as const).map((c) => (
                <label key={c} className="flex-1 cursor-pointer">
                  <input
                    type="radio"
                    name="condition"
                    value={c}
                    checked={condition === c}
                    onChange={() => setCondition(c)}
                    className="sr-only"
                  />
                  <div
                    className={cls(
                      "py-3 rounded-2xl text-sm font-semibold text-center transition-all",
                      condition === c
                        ? "bg-dm-dark text-dm-gold border border-dm-gold/30"
                        : "bg-white border border-dm-gold/20 text-dm-dark"
                    )}
                  >
                    {c === "new" ? "Nuevo" : "Usado"}
                  </div>
                </label>
              ))}
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">
              {error}
            </div>
          )}

          <GoldButton
            onClick={() => {
              const err = validateData();
              if (err) {
                setError(err);
                return;
              }
              setError(null);
              setStep("content");
            }}
          >
            Continuar →
          </GoldButton>
          <BackButton onClick={() => setStep("photos")} label="← Volver a Fotos" />
        </div>
      </div>
    );
  }

  // ─── PASO 3: Contenido ────────────────────────────────────────────────────

  if (step === "content") {
    const noneChecked = !genDesc && !genTags && !genSku;
    const showDesc = !genDesc || descState !== "idle";
    const showTags = !genTags || tagsState !== "idle";
    const showSku = !genSku || skuState !== "idle";

    return (
      <div className="min-h-screen bg-dm-cream pb-10">
        <Header current="content" />
        <div className="p-4 space-y-4">
          <SectionTitle
            title="Generación de contenido"
            subtitle="Decide qué campos quieres que se generen automáticamente. Puedes editar todos los resultados."
          />

          {/* Resumen del producto */}
          <GoldCard className="p-4">
            <p className="font-bold text-dm-dark" style={{ fontFamily: "Georgia, serif" }}>
              {title || "Sin nombre"}
            </p>
            <p className="text-sm text-dm-gold mt-1">
              {AUDIENCE_LABELS[audience]} ·{" "}
              {selectedSizes.join(", ") || "—"} ·{" "}
              {price ? `$${price} MXN` : "Precio pendiente"}
            </p>
          </GoldCard>

          {/* Checkboxes de opciones */}
          <GoldCard className="divide-y divide-dm-gold/10">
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
              <label
                key={key}
                className="flex items-start gap-3 p-4 cursor-pointer select-none"
              >
                <div
                  className={cls(
                    "w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center mt-0.5 transition-all border-2",
                    checked
                      ? "bg-dm-gold border-dm-gold"
                      : "border-dm-gold/30 bg-white"
                  )}
                >
                  {checked && (
                    <span className="text-dm-dark text-xs font-bold">✓</span>
                  )}
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="sr-only"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-dm-dark">{label}</p>
                  <p className="text-xs text-dm-dark/40 mt-0.5">{sub}</p>
                </div>
                <StateIcon state={state} />
              </label>
            ))}
          </GoldCard>

          {/* Botón generar */}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || noneChecked}
            className={cls(
              "w-full py-4 rounded-2xl text-base font-bold transition-all",
              "bg-gradient-to-r from-dm-gold to-dm-gold-light text-dm-dark",
              "shadow-md shadow-dm-gold/20",
              "disabled:opacity-50 disabled:cursor-not-allowed",
              "flex items-center justify-center gap-2"
            )}
          >
            {generating ? (
              <>
                <span className="w-5 h-5 border-2 border-dm-dark/30 border-t-dm-dark rounded-full animate-spin inline-block" />
                Generando...
              </>
            ) : (
              <>✦ {generated ? "Regenerar contenido" : "Generar contenido seleccionado"}</>
            )}
          </button>

          {noneChecked && (
            <p className="text-xs text-center text-dm-dark/40">
              Desmarca todas las opciones solo si prefieres rellenar los campos
              manualmente.
            </p>
          )}

          {/* Resultados / campos manuales */}
          {(showDesc || showTags || showSku) && (
            <div className="space-y-4">
              {showDesc && (
                <>
                  <div>
                    <label className="text-sm font-semibold text-dm-dark block mb-2">
                      <span className="flex items-center gap-2">
                        Título para Marketplace
                        {genDesc && <StateIcon state={descState} />}
                        {!genDesc && (
                          <span className="text-dm-dark/40 font-normal text-xs">
                            (manual)
                          </span>
                        )}
                      </span>
                    </label>
                    {descState === "loading" ? (
                      <div className="h-12 bg-dm-gold/10 rounded-2xl animate-pulse" />
                    ) : (
                      <input
                        type="text"
                        value={aiTitle}
                        onChange={(e) => {
                          setAiTitle(e.target.value);
                          setAiTitleEdited(true);
                        }}
                        placeholder={
                          genDesc ? "" : "Título del anuncio en Facebook..."
                        }
                        className={inputCls}
                      />
                    )}
                  </div>

                  <div>
                    <label className="text-sm font-semibold text-dm-dark block mb-2">
                      <span className="flex items-center gap-2">
                        Descripción
                        {descState === "error" && (
                          <span className="text-red-500 text-xs">
                            Error — edita manualmente
                          </span>
                        )}
                      </span>
                    </label>
                    {descState === "loading" ? (
                      <div className="h-24 bg-dm-gold/10 rounded-2xl animate-pulse" />
                    ) : (
                      <textarea
                        value={aiDesc}
                        onChange={(e) => {
                          setAiDesc(e.target.value);
                          setAiDescEdited(true);
                        }}
                        rows={4}
                        placeholder={
                          genDesc
                            ? descState === "error"
                              ? "Escribe la descripción..."
                              : ""
                            : "Escribe la descripción..."
                        }
                        className={cls(
                          textareaCls,
                          descState === "error" && "border-red-200"
                        )}
                      />
                    )}
                  </div>
                </>
              )}

              {showTags && (
                <div>
                  <label className="text-sm font-semibold text-dm-dark block mb-2">
                    <span className="flex items-center gap-2">
                      Etiquetas del producto
                      {genTags && <StateIcon state={tagsState} />}
                      {!genTags && (
                        <span className="text-dm-dark/40 font-normal text-xs">
                          (manual)
                        </span>
                      )}
                    </span>
                  </label>
                  {tagsState === "loading" ? (
                    <div className="h-12 bg-dm-gold/10 rounded-2xl animate-pulse" />
                  ) : (
                    <input
                      type="text"
                      value={aiTags}
                      onChange={(e) => {
                        setAiTags(e.target.value);
                        setAiTagsEdited(true);
                      }}
                      placeholder="disfraz, halloween, adulto..."
                      className={inputCls}
                    />
                  )}
                  <p className="text-xs text-dm-dark/40 mt-1">
                    Separa las etiquetas mediante comas. La extensión las adaptará a
                    los campos disponibles.
                  </p>
                </div>
              )}

              {showSku && (
                <div>
                  <label className="text-sm font-semibold text-dm-dark block mb-2">
                    <span className="flex items-center gap-2">
                      SKU propuesto
                      {genSku && <StateIcon state={skuState} />}
                      {!genSku && (
                        <span className="text-dm-dark/40 font-normal text-xs">
                          (manual)
                        </span>
                      )}
                    </span>
                  </label>
                  {skuState === "loading" ? (
                    <div className="h-12 bg-dm-gold/10 rounded-2xl animate-pulse" />
                  ) : (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={aiSku}
                        onChange={(e) => {
                          setAiSku(e.target.value.toUpperCase());
                          setAiSkuEdited(true);
                        }}
                        placeholder="NOMBRE-TEMPORADA-AÑO"
                        className={cls(
                          inputCls,
                          "font-mono tracking-wider"
                        )}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          aiSku && navigator.clipboard.writeText(aiSku)
                        }
                        disabled={!aiSku}
                        className="bg-dm-gold/10 border border-dm-gold/25 px-3 rounded-2xl text-dm-gold disabled:opacity-40 hover:bg-dm-gold/20 transition-colors"
                        title="Copiar SKU"
                      >
                        📋
                      </button>
                    </div>
                  )}
                  <p className="text-xs text-dm-dark/40 mt-1">
                    La aplicación verificará que el SKU sea único antes de
                    guardarlo.
                  </p>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">
              {error}
            </div>
          )}

          <GoldButton onClick={() => setStep("review")}>
            Revisar producto →
          </GoldButton>
          <BackButton onClick={() => setStep("data")} label="← Volver a Datos" />
        </div>
      </div>
    );
  }

  // ─── PASO 4: Revisar ──────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-dm-cream pb-10">
      <Header current="review" />
      <div className="p-4 space-y-4">
        <SectionTitle
          title="Revisar producto"
          subtitle="Comprueba todos los datos antes de guardar el borrador en tu catálogo."
        />

        {/* Tarjeta de producto */}
        <div className="bg-white rounded-2xl overflow-hidden border border-dm-gold/20 shadow-sm">
          {photos.length > 0 ? (
            <img
              src={photos[0].previewUrl}
              alt=""
              className="w-full h-48 object-cover"
            />
          ) : (
            <div className="w-full h-32 bg-dm-gold/5 flex flex-col items-center justify-center text-dm-gold/30 border-b border-dm-gold/10">
              <span className="text-4xl">🖼️</span>
              <span className="text-sm mt-1 text-dm-dark/30">
                Fotografía pendiente
              </span>
            </div>
          )}
          <div className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs bg-dm-gold/15 text-dm-gold-dark border border-dm-gold/30 font-bold px-2.5 py-0.5 rounded-full">
                Borrador
              </span>
              <span className="text-xs text-dm-dark/40">
                {photos.length} foto{photos.length !== 1 ? "s" : ""}
              </span>
            </div>
            <p
              className="font-bold text-dm-dark text-lg leading-tight"
              style={{ fontFamily: "Georgia, serif" }}
            >
              {aiTitle || title}
            </p>
            <p
              className={cls(
                "text-xl font-bold mt-1",
                price ? "text-dm-gold" : "text-dm-dark/30"
              )}
            >
              {price ? `$${price} MXN` : "Precio pendiente"}
            </p>
            <p className="text-sm text-dm-dark/50 mt-1">
              {AUDIENCE_LABELS[audience]} · {selectedSizes.join(", ")} ·{" "}
              {condition === "new" ? "Nuevo" : "Usado"}
            </p>
            {aiDesc && (
              <p className="text-sm text-dm-dark/60 mt-2 line-clamp-3">
                {aiDesc}
              </p>
            )}
            <div className="mt-3 pt-3 border-t border-dm-gold/10 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-dm-dark/40">SKU</span>
                <span className="font-mono font-bold text-dm-dark tracking-wider text-xs">
                  {aiSku || "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-dm-dark/40">Existencias</span>
                <span className="font-bold text-dm-gold">{stock}</span>
              </div>
              {aiTags && (
                <div className="flex justify-between gap-4">
                  <span className="text-dm-dark/40 flex-shrink-0">
                    Etiquetas
                  </span>
                  <span className="text-dm-dark/50 text-xs text-right truncate">
                    {aiTags}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-dm-dark/40">Guardar copia de fotos</span>
                <span className="text-dm-dark/60">
                  {offerSave ? "Solicitado" : "No"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Checklist de validación */}
        <GoldCard className="p-4">
          <p
            className="font-bold text-dm-dark mb-3"
            style={{ fontFamily: "Georgia, serif" }}
          >
            Validación antes de publicar
          </p>
          <div className="space-y-2">
            {validations.map(({ label, ok, required }) => {
              const isWarn = !ok && !required;
              const isError = !ok && required;
              return (
                <div key={label} className="flex items-center gap-2 text-sm">
                  <span className="text-base flex-shrink-0">
                    {ok ? "✅" : isWarn ? "⚠️" : "❌"}
                  </span>
                  <span
                    className={cls(
                      isError
                        ? "text-red-600 font-semibold"
                        : isWarn
                        ? "text-dm-dark/50"
                        : "text-dm-dark"
                    )}
                  >
                    {label}
                  </span>
                  {isWarn && (
                    <span className="text-dm-gold/60 text-xs">(pendiente)</span>
                  )}
                </div>
              );
            })}
          </div>
        </GoldCard>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className={cls(
            "w-full py-5 rounded-2xl text-lg font-bold transition-all",
            "bg-gradient-to-r from-dm-gold to-dm-gold-light text-dm-dark",
            "shadow-md shadow-dm-gold/20",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "flex items-center justify-center gap-2"
          )}
        >
          💾 Guardar borrador
        </button>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setStep("content")}
            className="flex-1 bg-white border border-dm-gold/20 text-dm-dark py-3 rounded-2xl text-sm font-semibold"
          >
            ← Atrás
          </button>
          <button
            type="button"
            onClick={() => {
              resetAll();
              setStep("photos");
            }}
            className="flex-1 bg-white border border-dm-gold/20 text-dm-dark py-3 rounded-2xl text-sm font-semibold"
          >
            ↺ Revisar desde inicio
          </button>
        </div>
      </div>
    </div>
  );
}
