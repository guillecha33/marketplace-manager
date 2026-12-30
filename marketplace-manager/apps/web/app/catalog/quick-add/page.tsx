"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Camera, ImagePlus, Trash2, Star, Download, GripVertical,
  Sparkles, RefreshCw, Check, AlertCircle, Info,
  ChevronLeft, Save, Package, Plus,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { buildSkuPreview, generateTags, detectSeason } from "@/lib/tags";
import {
  DndContext, closestCenter, PointerSensor, TouchSensor,
  useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, rectSortingStrategy, arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// ─── Constantes ───────────────────────────────────────────────────────────────

const CATEGORIES = [
  "Disfraces", "Accesorios", "Decoración", "Calzado",
  "Maquillaje", "Pelucas", "General",
];
const DEFAULT_SEASONS = ["General", "Halloween", "Navidad", "Carnaval", "Primavera", "Verano"];
const SIZES_BY_AUDIENCE = {
  baby:  ["0-6m", "6-12m", "12-18m", "18-24m", "Única"],
  child: ["2", "3", "4", "5", "6", "7", "8", "10", "12", "14", "Única"],
  adult: ["XS", "S", "M", "L", "XL", "XXL", "Única"],
} as const;
const AUDIENCE_LABEL: Record<string, string> = {
  baby: "Bebé", child: "Niño/a", adult: "Adulto",
};
const STEP_LABELS = ["Fotos", "Datos", "IA y SKU", "Revisar"];

// ─── Tipos ────────────────────────────────────────────────────────────────────

type Step = 0 | 1 | 2 | 3;
type Audience = "baby" | "child" | "adult";
type GenState = "idle" | "loading" | "done" | "error";
interface PhotoItem { id: string; file: File; previewUrl: string; }

// ─── Helpers ──────────────────────────────────────────────────────────────────

function cls(...args: (string | false | undefined | null)[]) {
  return args.filter(Boolean).join(" ");
}

// ─── SortablePhoto ────────────────────────────────────────────────────────────

function SortablePhoto({
  photo, isCover, saveToDevice, onRemove, onSetCover,
}: {
  photo: PhotoItem; isCover: boolean; saveToDevice: boolean;
  onRemove: () => void; onSetCover: () => void;
}) {
  const {
    attributes, listeners, setNodeRef, transform, transition, isDragging,
  } = useSortable({ id: photo.id });

  const handleDownload = useCallback(() => {
    const a = document.createElement("a");
    a.href = photo.previewUrl;
    a.download = `foto-${photo.id.slice(-6)}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [photo]);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cls(
        "relative aspect-square rounded-xl overflow-hidden border border-dm-border bg-dm-bg",
        isDragging && "opacity-50 z-50 shadow-dm-lg",
      )}
    >
      <img src={photo.previewUrl} alt="" className="w-full h-full object-cover" />

      {/* Portada badge / Set portada */}
      {isCover ? (
        <span className="absolute top-1 left-1 text-[9px] bg-dm-gold text-white px-1.5 py-0.5 rounded font-semibold">
          Portada
        </span>
      ) : (
        <button
          type="button"
          onClick={onSetCover}
          title="Marcar como portada"
          className="absolute top-1 left-1 w-6 h-6 bg-black/50 rounded flex items-center justify-center hover:bg-dm-gold/80 transition-colors"
        >
          <Star className="h-3 w-3 text-white" />
        </button>
      )}

      {/* Eliminar */}
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-1 right-1 w-6 h-6 bg-black/50 rounded flex items-center justify-center hover:bg-dm-error/80 transition-colors"
      >
        <Trash2 className="h-3 w-3 text-white" />
      </button>

      {/* Arrastrar */}
      <div
        {...attributes}
        {...listeners}
        className="absolute bottom-1 left-1 w-6 h-6 bg-black/50 rounded flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical className="h-3 w-3 text-white" />
      </div>

      {/* Descargar */}
      {saveToDevice && (
        <button
          type="button"
          onClick={handleDownload}
          title="Descargar foto"
          className="absolute bottom-1 right-1 w-6 h-6 bg-black/50 rounded flex items-center justify-center hover:bg-dm-gold/80 transition-colors"
        >
          <Download className="h-3 w-3 text-white" />
        </button>
      )}
    </div>
  );
}

// ─── Stepper ──────────────────────────────────────────────────────────────────

function Stepper({ step }: { step: Step }) {
  return (
    <div className="flex items-center px-4 pb-3 gap-0.5">
      {STEP_LABELS.map((label, i) => (
        <div key={label} className="flex items-center gap-0.5 flex-1 min-w-0">
          <div className="flex flex-col items-center gap-0.5 flex-shrink-0">
            <div
              className={cls(
                "w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-all",
                i < step  ? "bg-dm-gold text-white" :
                i === step ? "bg-dm-gold text-white ring-2 ring-dm-gold/30 ring-offset-1 ring-offset-dm-text" :
                             "bg-white/10 text-white/40",
              )}
            >
              {i < step ? <Check className="h-3 w-3" /> : i + 1}
            </div>
            <span
              className={cls(
                "text-[9px] font-medium whitespace-nowrap",
                i === step ? "text-dm-gold" :
                i < step   ? "text-dm-gold/60" : "text-white/30",
              )}
            >
              {label}
            </span>
          </div>
          {i < 3 && (
            <div
              className={cls(
                "flex-1 h-px mx-1 mt-[-8px]",
                i < step ? "bg-dm-gold/50" : "bg-white/15",
              )}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// ─── GenStateIcon ─────────────────────────────────────────────────────────────

function GenStateIcon({ state }: { state: GenState }) {
  if (state === "loading") return <RefreshCw className="h-4 w-4 text-dm-gold animate-spin flex-shrink-0" />;
  if (state === "done")    return <Check className="h-4 w-4 text-dm-success flex-shrink-0" />;
  if (state === "error")   return <AlertCircle className="h-4 w-4 text-dm-error flex-shrink-0" />;
  return null;
}

// ─── Validation item ──────────────────────────────────────────────────────────

function ValidationItem({ label, ok, required }: { label: string; ok: boolean; required: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {ok ? (
        <Check className="h-4 w-4 text-dm-success flex-shrink-0" />
      ) : required ? (
        <AlertCircle className="h-4 w-4 text-dm-error flex-shrink-0" />
      ) : (
        <Info className="h-4 w-4 text-amber-500 flex-shrink-0" />
      )}
      <span className={cls(
        "text-sm",
        ok ? "text-dm-text-muted" : required ? "text-dm-error" : "text-amber-600",
      )}>
        {label}
      </span>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function QuickAddPage() {
  const [step, setStep]           = useState<Step>(0);
  const [submitting, setSubmitting]   = useState(false);
  const [downloading, setDownloading] = useState(false);
  const urlsRef = useRef<string[]>([]);

  // ── Step 1: Fotos ──────────────────────────────────────────────────────────
  const [photos, setPhotos]         = useState<PhotoItem[]>([]);
  const [coverIndex, setCoverIndex] = useState(0);
  const [saveToDevice, setSaveToDevice] = useState(true);

  // ── Step 2: Datos ──────────────────────────────────────────────────────────
  const [title, setTitle]       = useState("");
  const [category, setCategory] = useState("Disfraces");
  const [audience, setAudience] = useState<Audience>("adult");
  const [sizes, setSizes]       = useState<string[]>([]);
  const [season, setSeason]     = useState("General");
  const [seasonManual, setSeasonManual] = useState(false);
  const [extraSeasons, setExtraSeasons] = useState<string[]>([]);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [addingNewSeason, setAddingNewSeason] = useState(false);
  const [newSeasonText, setNewSeasonText] = useState("");
  const [condition, setCondition] = useState("new");
  const [extraConditions, setExtraConditions] = useState<string[]>([]);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryText, setNewCategoryText] = useState("");
  const [addingCondition, setAddingCondition] = useState(false);
  const [newConditionText, setNewConditionText] = useState("");
  const [price, setPrice]       = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [stock, setStock]       = useState("1");

  // ── Step 3: IA y SKU ───────────────────────────────────────────────────────
  const [genDesc, setGenDesc]   = useState(true);
  const [genTags, setGenTags]   = useState(true);
  const [genSku, setGenSku]     = useState(true);

  const [description, setDescription] = useState("");
  const [descEdited, setDescEdited]   = useState(false);
  const [descState, setDescState]     = useState<GenState>("idle");

  const [tagsValue, setTagsValue] = useState("");
  const [tagsEdited, setTagsEdited] = useState(false);
  const [tagsState, setTagsState] = useState<GenState>("idle");

  const [sku, setSku]           = useState("");
  const [skuEdited, setSkuEdited] = useState(false);
  const [skuState, setSkuState] = useState<GenState>("idle");

  // ── Efectos ────────────────────────────────────────────────────────────────

  // Cargar temporadas y categorías personalizadas ya existentes en la BD
  useEffect(() => {
    fetch("/api/seasons")
      .then((r) => r.ok ? r.json() : null)
      .then((data: { seasons: string[] } | null) => {
        if (!data) return;
        const custom = data.seasons.filter((s) => !DEFAULT_SEASONS.includes(s));
        if (custom.length > 0) setExtraSeasons(custom);
      })
      .catch(() => {});
    fetch("/api/categories")
      .then((r) => r.ok ? r.json() : null)
      .then((data: { categories: string[] } | null) => {
        if (!data) return;
        const extra = data.categories.filter((c) => !CATEGORIES.includes(c));
        if (extra.length > 0) setExtraCategories(extra);
      })
      .catch(() => {});
    fetch("/api/conditions")
      .then((r) => r.ok ? r.json() : null)
      .then((data: { conditions: string[] } | null) => {
        if (!data) return;
        const extra = data.conditions.filter((c) => c !== "new" && c !== "used");
        if (extra.length > 0) setExtraConditions(extra);
      })
      .catch(() => {});
  }, []);

  // Auto-detectar temporada
  useEffect(() => {
    if (seasonManual) return;
    const detected = detectSeason(title);
    setSeason(detected);
  }, [title, seasonManual]);

  // Limpiar tallas al cambiar audiencia
  useEffect(() => { setSizes([]); }, [audience]);

  // Revocar Object URLs al desmontar
  useEffect(() => {
    const urls = urlsRef.current;
    return () => { urls.forEach(URL.revokeObjectURL); };
  }, []);

  // ── DnD ────────────────────────────────────────────────────────────────────
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor,   { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setPhotos((prev) => {
      const oldIdx = prev.findIndex((p) => p.id === active.id);
      const newIdx = prev.findIndex((p) => p.id === over.id);
      setCoverIndex((ci) => {
        if (ci === oldIdx) return newIdx;
        if (oldIdx < ci && newIdx >= ci) return ci - 1;
        if (oldIdx > ci && newIdx <= ci) return ci + 1;
        return ci;
      });
      return arrayMove(prev, oldIdx, newIdx);
    });
  }, []);

  // ── Fotos ──────────────────────────────────────────────────────────────────
  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const added: PhotoItem[] = Array.from(files).map((f) => {
      const url = URL.createObjectURL(f);
      urlsRef.current.push(url);
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        previewUrl: url,
      };
    });
    setPhotos((prev) => [...prev, ...added].slice(0, 10));
  }, []);

  const removePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      setCoverIndex((ci) => {
        if (idx === ci) return 0;
        if (idx < ci) return ci - 1;
        return ci;
      });
      return prev.filter((_, i) => i !== idx);
    });
  }, []);

  const toggleSize = useCallback((size: string) => {
    setSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size],
    );
  }, []);

  // ── Generación ─────────────────────────────────────────────────────────────

  const generateDescription = useCallback(async (force = false) => {
    if (!force && descEdited && description) {
      if (!window.confirm("¿Reemplazar la descripción editada manualmente?")) return;
    }
    setDescState("loading");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: "quick-add",
          title: title || "Producto",
          category,
          price: parseFloat(price) || 0,
          description: "",
          sizes: sizes.join(", "),
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setDescription(data.description ?? "");
      setDescEdited(false);
      setDescState("done");
    } catch {
      setDescState("error");
    }
  }, [title, category, price, sizes, description, descEdited]);

  const generateTagsNow = useCallback((force = false) => {
    if (!force && tagsEdited && tagsValue) {
      if (!window.confirm("¿Reemplazar las etiquetas editadas manualmente?")) return;
    }
    const tagArr = generateTags(title, category, audience, sizes);
    setTagsValue(tagArr.join(", "));
    setTagsEdited(false);
    setTagsState("done");
  }, [title, category, audience, sizes, tagsEdited, tagsValue]);

  const generateSkuNow = useCallback(async (force = false) => {
    if (!force && skuEdited && sku) {
      if (!window.confirm("¿Reemplazar el SKU editado manualmente?")) return;
    }
    setSkuState("loading");
    const preview = buildSkuPreview(
      title, description, category,
      season !== "General" ? season : undefined,
    );
    try {
      const res = await fetch(`/api/quick-add?sku=${encodeURIComponent(preview)}`);
      const data = await res.json();
      setSku(data.available ? preview : `${preview}-${Date.now().toString().slice(-3)}`);
      setSkuEdited(false);
      setSkuState("done");
    } catch {
      setSku(preview);
      setSkuEdited(false);
      setSkuState("done");
    }
  }, [title, description, category, season, sku, skuEdited]);

  // Disparar generaciones al entrar al paso 3
  const enterStep3 = useCallback(async () => {
    setStep(2);
    const tasks: Promise<void>[] = [];
    if (genDesc && !descEdited) tasks.push(generateDescription(true));
    if (genTags && !tagsEdited) tasks.push(Promise.resolve(generateTagsNow(true)));
    if (genSku  && !skuEdited)  tasks.push(generateSkuNow(true));
    await Promise.allSettled(tasks);
  }, [genDesc, genTags, genSku, descEdited, tagsEdited, skuEdited,
      generateDescription, generateTagsNow, generateSkuNow]);

  // ── Validación ─────────────────────────────────────────────────────────────
  const priceNum     = parseFloat(price) || 0;
  const salePriceNum = parseFloat(salePrice) || 0;

  const validations = [
    { key: "title",     label: "Nombre del producto",          ok: title.trim().length > 0,         required: true  },
    { key: "sizes",     label: "Talla seleccionada",           ok: sizes.length > 0,                required: true  },
    { key: "price",     label: "Precio válido",                ok: priceNum > 0,                    required: true  },
    { key: "salePrice", label: "Oferta menor al precio",       ok: !salePrice || (salePriceNum > 0 && salePriceNum < priceNum), required: false },
    { key: "photos",    label: "Al menos una foto",            ok: photos.length > 0,               required: true  },
    { key: "stock",     label: "Existencias sin negativos",    ok: parseInt(stock) >= 0,            required: true  },
    { key: "sku",       label: "SKU informado",                ok: sku.trim().length > 0,           required: true  },
  ] as const;

  const canSaveDraft    = title.trim().length > 0;
  const canSaveComplete = validations.every((v) => !v.required || v.ok);

  // ── Guardar ────────────────────────────────────────────────────────────────
  const handleSave = async (asDraft: boolean) => {
    if (submitting) return;
    if (asDraft && !canSaveDraft) {
      toast({ title: "El nombre es requerido", variant: "destructive" }); return;
    }
    if (!asDraft && !canSaveComplete) {
      toast({ title: "Completa los campos requeridos antes de registrar", variant: "destructive" }); return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title:       title.trim(),
          audience,
          sizes:       sizes.length > 0 ? sizes : ["Única"],
          price:       priceNum,
          stock:       parseInt(stock) || 1,
          condition,
          description,
          tags:        tagsValue,
          sku:         sku || undefined,
          category,
          season,
          status:      asDraft || priceNum === 0 ? "DRAFT" : "ACTIVE",
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al guardar");
      }

      const product = await res.json();

      // Subir fotos — portada primero para que la API la marque como cover
      let photoFailed = false;
      let photoFailReason = "";
      if (photos.length > 0) {
        const fd = new FormData();
        const ordered = [
          photos[coverIndex],
          ...photos.filter((_, i) => i !== coverIndex),
        ];
        ordered.forEach((p) => fd.append("files", p.file));
        try {
          const photoRes = await fetch(`/api/products/${product.productId}/images`, {
            method: "POST", body: fd,
          });
          if (!photoRes.ok) {
            const photoErr = await photoRes.json().catch(() => ({}));
            photoFailed = true;
            photoFailReason = (photoErr as { error?: string }).error
              ?? `Error ${photoRes.status} al subir fotos`;
          }
        } catch {
          photoFailed = true;
          photoFailReason = "Sin conexión al subir las fotos";
        }
      }

      // Actualizar salePrice si se proporcionó
      if (salePriceNum > 0) {
        await fetch(`/api/products/${product.productId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ salePrice: salePriceNum }),
        }).catch(() => {});
      }

      if (photoFailed) {
        toast({
          title: asDraft ? "Borrador guardado — fotos no subidas" : "Producto registrado — fotos no subidas",
          description: `${photoFailReason}. Puedes agregar las fotos desde la página del producto.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: asDraft ? "Borrador guardado" : "¡Producto registrado!",
          description: product.title,
        });
      }
      window.location.href = `/catalog/${product.productId}`;
    } catch (err) {
      toast({
        title: "Error al guardar",
        description: err instanceof Error ? err.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Descargar fotos al dispositivo ─────────────────────────────────────────
  const downloadAllPhotos = useCallback(async () => {
    if (photos.length === 0) return;
    setDownloading(true);
    try {
      // Chrome / Edge / Android Chrome: File System Access API
      if ("showDirectoryPicker" in window) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const dirHandle = await (window as any).showDirectoryPicker({
            id: "dm-fotos",
            mode: "readwrite",
            startIn: "pictures",
          });
          for (const photo of photos) {
            const fileName = `foto-${photo.id.slice(-6)}.jpg`;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const fileHandle = await (dirHandle as any).getFileHandle(fileName, { create: true });
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const writable = await (fileHandle as any).createWritable();
            await writable.write(photo.file);
            await writable.close();
          }
          toast({
            title: `${photos.length} foto${photos.length !== 1 ? "s" : ""} guardada${photos.length !== 1 ? "s" : ""}`,
            description: "Guardadas en la carpeta seleccionada.",
          });
          return;
        } catch (err) {
          // Usuario canceló el selector → no hacer nada más
          if ((err as { name?: string })?.name === "AbortError") return;
          // Otro error → caer al fallback por anchor
        }
      }

      // Fallback: descargas por <a download> (descarga a Descargas / Files)
      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        const a = document.createElement("a");
        a.href = photo.previewUrl;
        a.download = `foto-${photo.id.slice(-6)}.jpg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        // Pequeña pausa para evitar que el navegador bloquee múltiples descargas
        if (i < photos.length - 1) {
          await new Promise<void>((r) => setTimeout(r, 400));
        }
      }
      toast({
        title: `${photos.length} foto${photos.length !== 1 ? "s" : ""} descargada${photos.length !== 1 ? "s" : ""}`,
        description: "Revisa tu carpeta de Descargas.",
      });
    } catch {
      // Fallo silencioso — no bloquear el flujo
    } finally {
      setDownloading(false);
    }
  }, [photos]);

  // ── Navegación entre pasos ─────────────────────────────────────────────────
  const handleNext = async () => {
    if (step === 0 && saveToDevice && photos.length > 0) {
      await downloadAllPhotos();
    }
    if (step === 1 && sizes.length === 0) {
      toast({ title: "Selecciona al menos una talla", variant: "destructive" }); return;
    }
    if (step === 1 && !title.trim()) {
      toast({ title: "El nombre es requerido", variant: "destructive" }); return;
    }
    if (step === 1) { await enterStep3(); return; }
    setStep((s) => Math.min(s + 1, 3) as Step);
  };

  const handleBack = () => setStep((s) => Math.max(s - 1, 0) as Step);

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col min-h-screen bg-dm-bg">

      {/* ── Header de marca ──────────────────────────────────────────────── */}
      <header className="bg-dm-text text-white sticky top-0 z-30 shadow-lg">
        <div className="flex items-center gap-3 px-4 pt-4 pb-2">
          <Link
            href="/catalog"
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 transition-colors flex-shrink-0"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative w-7 h-7 flex-shrink-0">
              <Image src="/logo-dm.png" alt="DM" fill className="object-contain" onError={() => {}} />
            </div>
            <div className="min-w-0">
              <p className="text-[9px] text-dm-gold/70 uppercase tracking-widest font-medium leading-none">
                Registrar producto
              </p>
              <p className="text-sm font-semibold truncate leading-tight mt-0.5">
                {title || "Nuevo disfraz"}
              </p>
            </div>
          </div>
          {/* Guardar borrador rápido */}
          {canSaveDraft && step > 0 && (
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={submitting}
              className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 transition-colors flex-shrink-0"
              title="Guardar borrador"
            >
              <Save className="h-4 w-4 text-dm-gold" />
            </button>
          )}
        </div>
        <Stepper step={step} />
      </header>

      {/* ── Contenido del paso ───────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto pb-28 md:pb-20">
        <div className="max-w-lg mx-auto px-4 py-5 space-y-4">

          {/* ════════════════════════════════════════════════════════════════
              PASO 1 — FOTOS
          ════════════════════════════════════════════════════════════════ */}
          {step === 0 && (
            <>
              <div>
                <h2 className="text-base font-semibold text-dm-text">Fotografías del producto</h2>
                <p className="text-sm text-dm-text-muted mt-0.5">
                  Agrega hasta 10 fotos. La primera será la portada (puedes cambiarla).
                </p>
              </div>

              {/* Grid de fotos */}
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={photos.map((p) => p.id)} strategy={rectSortingStrategy}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {photos.map((photo, i) => (
                      <SortablePhoto
                        key={photo.id}
                        photo={photo}
                        isCover={i === coverIndex}
                        saveToDevice={saveToDevice}
                        onRemove={() => removePhoto(photo.id)}
                        onSetCover={() => setCoverIndex(i)}
                      />
                    ))}
                    {photos.length === 0 && (
                      <div className="col-span-3 aspect-video rounded-xl border-2 border-dashed border-dm-border flex flex-col items-center justify-center gap-2">
                        <Package className="h-8 w-8 text-dm-border-strong" />
                        <p className="text-sm text-dm-text-muted">Sin fotos aún</p>
                        <p className="text-xs text-dm-text-muted">
                          Puedes continuar sin fotos y guardar como borrador
                        </p>
                      </div>
                    )}
                  </div>
                </SortableContext>
              </DndContext>

              {/* Botones de agregar foto */}
              {photos.length < 10 && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="card-base p-3 flex flex-col items-center gap-1.5 cursor-pointer hover:border-dm-gold/40 hover:shadow-dm-md transition-all border border-dm-border rounded-xl">
                    <Camera className="h-6 w-6 text-dm-gold" />
                    <span className="text-sm font-medium text-dm-text">Tomar foto</span>
                    <input
                      type="file" accept="image/*" capture="environment"
                      className="hidden"
                      onChange={(e) => addFiles(e.target.files)}
                    />
                  </label>
                  <label className="card-base p-3 flex flex-col items-center gap-1.5 cursor-pointer hover:border-dm-gold/40 hover:shadow-dm-md transition-all border border-dm-border rounded-xl">
                    <ImagePlus className="h-6 w-6 text-dm-gold" />
                    <span className="text-sm font-medium text-dm-text">Galería</span>
                    <input
                      type="file" accept="image/*" multiple
                      className="hidden"
                      onChange={(e) => addFiles(e.target.files)}
                    />
                  </label>
                </div>
              )}

              {/* Guardar en dispositivo */}
              <div className="card-base p-3 border border-dm-border rounded-xl">
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="saveToDevice"
                    checked={saveToDevice}
                    onCheckedChange={(v) => setSaveToDevice(!!v)}
                    className="mt-0.5"
                  />
                  <div>
                    <label htmlFor="saveToDevice" className="text-sm font-medium text-dm-text cursor-pointer">
                      Guardar copia en el dispositivo
                    </label>
                    <p className="text-xs text-dm-text-muted mt-0.5">
                      Las fotos se descargan automáticamente al presionar <strong>Continuar</strong>.
                      En Chrome/Android se abrirá un selector de carpeta.
                      {" "}En iPhone usa el ícono ↓ de cada foto o mantén pulsada la imagen y elige <em>Añadir a Fotos</em>.
                    </p>
                  </div>
                </div>
              </div>

              {photos.length > 0 && (
                <p className="text-xs text-dm-text-muted text-center">
                  {photos.length} foto{photos.length !== 1 ? "s" : ""} · Arrastra para reordenar · Toca ★ para cambiar portada
                </p>
              )}
            </>
          )}

          {/* ════════════════════════════════════════════════════════════════
              PASO 2 — DATOS
          ════════════════════════════════════════════════════════════════ */}
          {step === 1 && (
            <>
              <div>
                <h2 className="text-base font-semibold text-dm-text">Información del producto</h2>
                <p className="text-sm text-dm-text-muted mt-0.5">
                  Completa los datos del disfraz.
                </p>
              </div>

              {/* Nombre */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="title" className="text-label">Nombre *</Label>
                  <Input
                    id="title"
                    placeholder="Ej. Disfraz de Bruja Clásica"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="input-base"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-label">Categoría</Label>
                    <div className="flex gap-1.5">
                      <Select value={category} onValueChange={setCategory}>
                        <SelectTrigger className="border-dm-border h-9 text-sm flex-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[...CATEGORIES, ...extraCategories].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 flex-shrink-0 border-dm-border"
                        onClick={() => { setNewCategoryText(""); setAddingCategory(true); }}
                        title="Agregar categoría"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-label">Condición</Label>
                    <div className="flex gap-1.5">
                      <Select value={condition} onValueChange={setCondition}>
                        <SelectTrigger className="border-dm-border h-9 text-sm flex-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="new">Nuevo</SelectItem>
                          <SelectItem value="used">Usado</SelectItem>
                          {extraConditions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 flex-shrink-0 border-dm-border"
                        onClick={() => { setNewConditionText(""); setAddingCondition(true); }}
                        title="Agregar condición"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Audiencia y tallas */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-label">Público</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(["baby", "child", "adult"] as Audience[]).map((a) => (
                      <button
                        key={a} type="button"
                        onClick={() => setAudience(a)}
                        className={cls(
                          "py-2 rounded-lg text-sm font-medium border transition-colors",
                          audience === a
                            ? "bg-dm-gold border-dm-gold text-white"
                            : "border-dm-border text-dm-text-muted hover:border-dm-gold/50",
                        )}
                      >
                        {AUDIENCE_LABEL[a]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-label">Tallas *</Label>
                    {sizes.length > 0 && (
                      <span className="text-xs text-dm-gold font-medium">{sizes.length} seleccionadas</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SIZES_BY_AUDIENCE[audience].map((size) => (
                      <button
                        key={size} type="button"
                        onClick={() => toggleSize(size)}
                        className={cls(
                          "px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors",
                          sizes.includes(size)
                            ? "bg-dm-gold border-dm-gold text-white"
                            : "border-dm-border text-dm-text-muted hover:border-dm-gold/50",
                        )}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                  {sizes.length === 0 && (
                    <p className="text-xs text-dm-error">Selecciona al menos una talla</p>
                  )}
                </div>
              </div>

              {/* Temporada */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-label">Temporada</Label>
                  {!seasonManual && season !== "General" && (
                    <span className="text-[10px] text-dm-gold bg-dm-surface-2 px-2 py-0.5 rounded">
                      Auto-detectado
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {[...DEFAULT_SEASONS, ...extraSeasons].map((s) => (
                    <button
                      key={s} type="button"
                      onClick={() => { setSeason(s); setSeasonManual(true); }}
                      className={cls(
                        "px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors",
                        season === s
                          ? "bg-dm-gold border-dm-gold text-white"
                          : "border-dm-border text-dm-text-muted hover:border-dm-gold/50",
                      )}
                    >
                      {s}
                    </button>
                  ))}
                  {addingNewSeason ? (
                    <form
                      className="flex gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = newSeasonText.trim();
                        if (name && ![...DEFAULT_SEASONS, ...extraSeasons].includes(name)) {
                          setExtraSeasons((prev) => [...prev, name]);
                        }
                        if (name) { setSeason(name); setSeasonManual(true); }
                        setAddingNewSeason(false);
                        setNewSeasonText("");
                      }}
                    >
                      <Input
                        autoFocus
                        value={newSeasonText}
                        onChange={(e) => setNewSeasonText(e.target.value)}
                        placeholder="Nueva temporada"
                        className="h-8 text-sm w-36 input-base"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 rounded-lg text-sm font-medium border border-dm-gold text-dm-gold hover:bg-dm-gold hover:text-white transition-colors"
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAddingNewSeason(false); setNewSeasonText(""); }}
                        className="px-2 py-1 rounded-lg text-sm font-medium border border-dm-border text-dm-text-muted hover:border-dm-error hover:text-dm-error transition-colors"
                      >
                        ✕
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingNewSeason(true)}
                      className="px-3 py-1.5 rounded-lg text-sm font-medium border border-dashed border-dm-border text-dm-text-muted hover:border-dm-gold hover:text-dm-gold transition-colors"
                    >
                      +
                    </button>
                  )}
                </div>
                {seasonManual && (
                  <button
                    type="button"
                    onClick={() => setSeasonManual(false)}
                    className="text-xs text-dm-text-muted hover:text-dm-gold transition-colors"
                  >
                    ↺ Volver a auto-detectar
                  </button>
                )}
              </div>

              {/* Precio, oferta y stock */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="price" className="text-label">Precio</Label>
                    <Input
                      id="price" type="number" min="0" step="1"
                      placeholder="350"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className="input-base"
                    />
                    {!price && (
                      <p className="text-[10px] text-dm-text-muted">Dejar vacío = borrador</p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="salePrice" className="text-label">Oferta</Label>
                    <Input
                      id="salePrice" type="number" min="0" step="1"
                      placeholder="300"
                      value={salePrice}
                      onChange={(e) => setSalePrice(e.target.value)}
                      className="input-base"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="stock" className="text-label">Stock/talla</Label>
                    <Input
                      id="stock" type="number" min="0"
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                      className="input-base"
                    />
                  </div>
                </div>
                {salePrice && salePriceNum >= priceNum && priceNum > 0 && (
                  <p className="text-xs text-dm-error">
                    La oferta debe ser menor al precio normal
                  </p>
                )}
              </div>
            </>
          )}

          {/* ════════════════════════════════════════════════════════════════
              PASO 3 — IA Y SKU
          ════════════════════════════════════════════════════════════════ */}
          {step === 2 && (
            <>
              <div>
                <h2 className="text-base font-semibold text-dm-text">Contenido generado</h2>
                <p className="text-sm text-dm-text-muted mt-0.5">
                  Generado automáticamente. Puedes editar el resultado.
                </p>
              </div>

              {/* Descripción */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="genDesc"
                    checked={genDesc}
                    onCheckedChange={(v) => setGenDesc(!!v)}
                  />
                  <label htmlFor="genDesc" className="text-sm font-medium text-dm-text cursor-pointer flex-1">
                    Descripción con IA
                  </label>
                  <GenStateIcon state={descState} />
                  {genDesc && (
                    <button
                      type="button"
                      onClick={() => generateDescription(false)}
                      disabled={descState === "loading"}
                      className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium flex items-center gap-1 disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      {descState === "idle" ? "Generar" : "Regenerar"}
                    </button>
                  )}
                </div>
                {(genDesc || description) && (
                  <div className="space-y-1.5">
                    {descState === "loading" && (
                      <div className="h-20 rounded-lg bg-dm-border/40 animate-skeleton" />
                    )}
                    {descState !== "loading" && (
                      <Textarea
                        value={description}
                        onChange={(e) => { setDescription(e.target.value); setDescEdited(true); }}
                        placeholder={genDesc ? "Generando descripción…" : "Escribe una descripción"}
                        className="input-base resize-none text-sm"
                        rows={4}
                      />
                    )}
                    {descState === "error" && (
                      <p className="text-xs text-dm-error">
                        No se pudo conectar con la IA. Escribe la descripción manualmente o reinténtalo.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Etiquetas */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="genTags"
                    checked={genTags}
                    onCheckedChange={(v) => setGenTags(!!v)}
                  />
                  <label htmlFor="genTags" className="text-sm font-medium text-dm-text cursor-pointer flex-1">
                    Etiquetas automáticas
                  </label>
                  <GenStateIcon state={tagsState} />
                  {genTags && (
                    <button
                      type="button"
                      onClick={() => generateTagsNow(false)}
                      className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium flex items-center gap-1"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Regenerar
                    </button>
                  )}
                </div>
                {(genTags || tagsValue) && (
                  <div className="space-y-1.5">
                    <Input
                      value={tagsValue}
                      onChange={(e) => { setTagsValue(e.target.value); setTagsEdited(true); }}
                      placeholder="halloween, adulto, disfraces, catrina…"
                      className="input-base text-sm"
                    />
                    <p className="text-xs text-dm-text-muted">
                      Separadas por coma · máximo 20
                    </p>
                    {tagsValue && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {tagsValue.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20).map((tag) => (
                          <span key={tag} className="text-[10px] bg-dm-surface-2 text-dm-gold px-2 py-0.5 rounded-full border border-dm-gold/20">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* SKU */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="genSku"
                    checked={genSku}
                    onCheckedChange={(v) => setGenSku(!!v)}
                  />
                  <label htmlFor="genSku" className="text-sm font-medium text-dm-text cursor-pointer flex-1">
                    SKU automático
                  </label>
                  <GenStateIcon state={skuState} />
                  {genSku && (
                    <button
                      type="button"
                      onClick={() => generateSkuNow(false)}
                      disabled={skuState === "loading"}
                      className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Regenerar
                    </button>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Input
                    value={sku}
                    onChange={(e) => { setSku(e.target.value); setSkuEdited(true); }}
                    placeholder={genSku ? "Generando SKU…" : "Ej. BRUJA-HALLOWEEN-2026"}
                    className="input-base text-sm font-mono"
                  />
                  <p className="text-xs text-dm-text-muted">
                    Formato: PalabraClave-Temporada-Año · La unicidad se verifica en servidor
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ════════════════════════════════════════════════════════════════
              PASO 4 — REVISAR
          ════════════════════════════════════════════════════════════════ */}
          {step === 3 && (
            <>
              <div>
                <h2 className="text-base font-semibold text-dm-text">Revisar producto</h2>
                <p className="text-sm text-dm-text-muted mt-0.5">
                  Comprueba todos los datos antes de guardar.
                </p>
              </div>

              {/* Fotos */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-dm-text">Fotos</p>
                  <button type="button" onClick={() => setStep(0)}
                    className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium">Editar</button>
                </div>
                {photos.length > 0 ? (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {photos.map((p, i) => (
                      <div key={p.id} className="relative flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-dm-border">
                        <img src={p.previewUrl} alt="" className="w-full h-full object-cover" />
                        {i === coverIndex && (
                          <span className="absolute top-0 left-0 text-[8px] bg-dm-gold text-white px-1 py-0.5 rounded-br">
                            ★
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-dm-text-muted italic">Sin fotos</p>
                )}
              </div>

              {/* Datos */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-dm-text">Datos</p>
                  <button type="button" onClick={() => setStep(1)}
                    className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium">Editar</button>
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                  <div>
                    <p className="text-label">Nombre</p>
                    <p className="text-dm-text font-medium">{title || <span className="text-dm-error">—</span>}</p>
                  </div>
                  <div>
                    <p className="text-label">Categoría</p>
                    <p className="text-dm-text">{category}</p>
                  </div>
                  <div>
                    <p className="text-label">Público</p>
                    <p className="text-dm-text">{AUDIENCE_LABEL[audience]}</p>
                  </div>
                  <div>
                    <p className="text-label">Condición</p>
                    <p className="text-dm-text">{condition === "new" ? "Nuevo" : "Usado"}</p>
                  </div>
                  <div>
                    <p className="text-label">Tallas</p>
                    <p className="text-dm-text">
                      {sizes.length > 0 ? sizes.join(", ") : <span className="text-dm-error">—</span>}
                    </p>
                  </div>
                  <div>
                    <p className="text-label">Temporada</p>
                    <p className="text-dm-text">{season}</p>
                  </div>
                  <div>
                    <p className="text-label">Precio</p>
                    <p className={cls("font-semibold", priceNum > 0 ? "text-dm-text" : "text-dm-text-muted")}>
                      {priceNum > 0 ? `$${priceNum}` : "Pendiente"}
                    </p>
                  </div>
                  {salePriceNum > 0 && (
                    <div>
                      <p className="text-label">Oferta</p>
                      <p className="text-dm-success font-semibold">${salePriceNum}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-label">Stock/talla</p>
                    <p className="text-dm-text">{stock}</p>
                  </div>
                </div>
              </div>

              {/* Contenido IA */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-dm-text">IA y SKU</p>
                  <button type="button" onClick={() => setStep(2)}
                    className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium">Editar</button>
                </div>
                {description && (
                  <div>
                    <p className="text-label mb-1">Descripción</p>
                    <p className="text-sm text-dm-text leading-relaxed line-clamp-3">{description}</p>
                  </div>
                )}
                {tagsValue && (
                  <div>
                    <p className="text-label mb-1">Etiquetas</p>
                    <div className="flex flex-wrap gap-1">
                      {tagsValue.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10).map((tag) => (
                        <span key={tag} className="text-[10px] bg-dm-surface-2 text-dm-gold px-2 py-0.5 rounded-full border border-dm-gold/20">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <p className="text-label mb-1">SKU</p>
                  <p className={cls("text-sm font-mono font-semibold", sku ? "text-dm-gold" : "text-dm-text-muted")}>
                    {sku || "Sin SKU"}
                  </p>
                </div>
              </div>

              {/* Validaciones */}
              <div className="card-base p-4 border border-dm-border rounded-xl space-y-2">
                <p className="text-sm font-semibold text-dm-text mb-3">Validación antes de publicar</p>
                {validations.map((v) => (
                  <ValidationItem key={v.key} label={v.label} ok={v.ok} required={v.required} />
                ))}
              </div>
            </>
          )}

        </div>
      </div>

      {/* ── Barra de acciones fija ───────────────────────────────────────── */}
      <div className="fixed bottom-14 md:bottom-0 left-0 right-0 z-[55] bg-dm-surface/95 backdrop-blur-sm border-t border-dm-border px-4 py-3 flex gap-3">
        {step > 0 && (
          <button
            type="button"
            onClick={handleBack}
            disabled={submitting}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-dm-border text-sm font-medium text-dm-text-muted hover:text-dm-text hover:border-dm-border-strong transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Atrás
          </button>
        )}

        {step < 3 && (
          <button
            type="button"
            onClick={handleNext}
            disabled={downloading}
            className="flex-1 py-2.5 rounded-lg bg-dm-gold hover:bg-dm-gold-dark text-white text-sm font-semibold shadow-dm-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {downloading ? "Guardando fotos…" : "Continuar →"}
          </button>
        )}

        {step === 3 && (
          <>
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={submitting || !canSaveDraft}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-dm-border text-sm font-medium text-dm-text-muted hover:text-dm-text disabled:opacity-40 transition-colors"
            >
              <Save className="h-4 w-4" />
              Borrador
            </button>
            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={submitting || !canSaveComplete}
              className="flex-1 py-2.5 rounded-lg bg-dm-gold hover:bg-dm-gold-dark text-white text-sm font-semibold shadow-dm-sm disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? "Guardando…" : "Registrar producto"}
            </button>
          </>
        )}
      </div>

      {/* Modal: Nueva categoría */}
      <Dialog open={addingCategory} onOpenChange={setAddingCategory}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Nueva categoría</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="Ej. Chamarras, Ropa, Sombreros..."
              value={newCategoryText}
              onChange={(e) => setNewCategoryText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddCategory(); }}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddingCategory(false)}>Cancelar</Button>
            <Button
              onClick={handleAddCategory}
              disabled={!newCategoryText.trim()}
              className="bg-dm-gold hover:bg-dm-gold-dark text-white"
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Nueva condición */}
      <Dialog open={addingCondition} onOpenChange={setAddingCondition}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Nueva condición</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="Ej. Seminuevo, Usado en buen estado..."
              value={newConditionText}
              onChange={(e) => setNewConditionText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleAddCondition(); }}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddingCondition(false)}>Cancelar</Button>
            <Button
              onClick={handleAddCondition}
              disabled={!newConditionText.trim()}
              className="bg-dm-gold hover:bg-dm-gold-dark text-white"
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  function handleAddCategory() {
    const name = newCategoryText.trim();
    if (!name) return;
    const allCats = [...CATEGORIES, ...extraCategories];
    if (allCats.some((c) => c.toLowerCase() === name.toLowerCase())) {
      toast({ title: "Ya existe", description: `La categoría "${name}" ya está disponible.`, variant: "destructive" });
      return;
    }
    setExtraCategories((prev) => [...prev, name]);
    setCategory(name);
    setAddingCategory(false);
    toast({ title: "Categoría agregada", description: name });
  }

  function handleAddCondition() {
    const name = newConditionText.trim();
    if (!name) return;
    const allConds = ["new", "used", ...extraConditions];
    if (allConds.some((c) => c.toLowerCase() === name.toLowerCase())) {
      toast({ title: "Ya existe", description: `La condición "${name}" ya está disponible.`, variant: "destructive" });
      return;
    }
    setExtraConditions((prev) => [...prev, name]);
    setCondition(name);
    setAddingCondition(false);
    toast({ title: "Condición agregada", description: name });
  }
}
