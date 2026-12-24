"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useDropzone } from "react-dropzone";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Upload,
  GripVertical,
  Trash2,
  Eye,
  EyeOff,
  Tv2,
  CheckCircle2,
  Clock,
  Package,
  Image as ImageIcon,
  Plus,
  AlertCircle,
  Loader2,
} from "lucide-react";
import Image from "next/image";
import { SlideCanvas } from "@/components/display/slide-canvas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPrice } from "@/lib/utils";

// ── Tipos ──────────────────────────────────────────────────────────────────────

interface ProductSlide {
  id: string;
  type: "product";
  order: number;
  durationMs: number;
  active: boolean;
  imageCaption: null;
  imageUrl: null;
  product: {
    id: string;
    title: string;
    price: number;
    salePrice: number | null;
    imageUrl: string | null;
  } | null;
}

interface ImageSlide {
  id: string;
  type: "image";
  order: number;
  durationMs: number;
  active: boolean;
  imageUrl: string;
  imageKey: string;
  imageProvider: string;
  imageCaption: string | null;
  product: null;
}

type Slide = ProductSlide | ImageSlide;

interface ProductOption {
  id: string;
  sku: string;
  title: string;
  price: number;
  images: { url: string; isCover: boolean }[];
}

// ── Componente: fila de slide con drag-and-drop ────────────────────────────────

function SortableSlide({
  slide,
  onToggle,
  onDelete,
  onDurationChange,
}: {
  slide: Slide;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onDurationChange: (id: string, ms: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: slide.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const thumb =
    slide.type === "product"
      ? slide.product?.imageUrl
      : slide.imageUrl;

  const label =
    slide.type === "product"
      ? slide.product?.title ?? "Producto eliminado"
      : slide.imageCaption ?? "Imagen promocional";

  const sublabel =
    slide.type === "product" && slide.product
      ? formatPrice(slide.product.salePrice ?? slide.product.price)
      : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 p-3 rounded-lg border bg-white transition-colors ${
        slide.active
          ? "border-dm-border"
          : "border-dm-border/40 opacity-60"
      }`}
    >
      {/* Handle */}
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-dm-text-muted hover:text-dm-text"
        aria-label="Arrastrar"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      {/* Miniatura */}
      <div className="relative w-16 h-9 rounded overflow-hidden flex-shrink-0 bg-dm-bg">
        {thumb ? (
          <Image src={thumb} alt="" fill className="object-cover" />
        ) : (
          <div className="flex items-center justify-center h-full">
            {slide.type === "product" ? (
              <Package className="h-4 w-4 text-dm-text-muted" />
            ) : (
              <ImageIcon className="h-4 w-4 text-dm-text-muted" />
            )}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-dm-text truncate">{label}</p>
        <p className="text-xs text-dm-text-muted">
          {slide.type === "product" ? (
            <span className="flex items-center gap-1">
              <Package className="h-3 w-3" />
              Producto{sublabel ? ` · ${sublabel}` : ""}
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <ImageIcon className="h-3 w-3" />
              Imagen
            </span>
          )}
        </p>
      </div>

      {/* Duración */}
      <div className="flex items-center gap-1 flex-shrink-0">
        <Clock className="h-3 w-3 text-dm-text-muted" />
        <Input
          type="number"
          min={1}
          max={300}
          value={Math.round(slide.durationMs / 1000)}
          onChange={(e) => {
            const secs = Math.min(300, Math.max(1, parseInt(e.target.value) || 10));
            onDurationChange(slide.id, secs * 1000);
          }}
          className="w-16 h-7 text-xs text-center"
          aria-label="Duración en segundos"
        />
        <span className="text-xs text-dm-text-muted">s</span>
      </div>

      {/* Acciones */}
      <button
        onClick={() => onToggle(slide.id)}
        className="text-dm-text-muted hover:text-dm-text"
        title={slide.active ? "Desactivar" : "Activar"}
      >
        {slide.active ? (
          <Eye className="h-4 w-4" />
        ) : (
          <EyeOff className="h-4 w-4" />
        )}
      </button>
      <button
        onClick={() => onDelete(slide.id)}
        className="text-red-400 hover:text-red-600"
        title="Eliminar"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

// ── Componente: vista previa 16:9 ──────────────────────────────────────────────

function SlidePreview({ slide }: { slide: Slide | null }) {
  if (!slide) {
    return (
      <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden flex items-center justify-center">
        <div className="text-center text-white/40">
          <Tv2 className="h-12 w-12 mx-auto mb-2" />
          <p className="text-sm">Sin diapositivas</p>
        </div>
      </div>
    );
  }

  const thumb =
    slide.type === "product" ? slide.product?.imageUrl : slide.imageUrl;
  const title =
    slide.type === "product"
      ? slide.product?.title ?? "Producto"
      : slide.imageCaption ?? "";
  const price =
    slide.type === "product" && slide.product
      ? formatPrice(slide.product.salePrice ?? slide.product.price)
      : null;

  return (
    <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden">
      {thumb ? (
        <SlideCanvas
          src={thumb}
          alt={title}
          caption={title || undefined}
          price={price ?? undefined}
          mode="adapt"
        />
      ) : (
        <div className="flex items-center justify-center h-full">
          <Package className="h-16 w-16 text-white/20" />
        </div>
      )}
    </div>
  );
}

// ── Componente: modal de selección de producto ─────────────────────────────────

function ProductPickerModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (product: ProductOption) => void;
}) {
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  // Limpiar búsqueda al cerrar el modal
  useEffect(() => {
    if (!open) { setSearchInput(""); setSearch(""); }
  }, [open]);

  // Debounce 300ms para no flood de requests
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const params = new URLSearchParams({ status: "ACTIVE" });
    if (search) params.set("search", search);
    fetch(`/api/products?${params}`)
      .then((r) => r.ok ? r.json() : Promise.reject(new Error("Error al cargar productos")))
      .then((data) => setProducts(Array.isArray(data) ? data : data.products ?? []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [open, search]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Seleccionar producto</DialogTitle>
        </DialogHeader>
        <Input
          placeholder="Buscar producto…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="mb-3"
        />
        <div className="overflow-y-auto flex-1 space-y-2">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-dm-text-muted" />
            </div>
          ) : products.length === 0 ? (
            <p className="text-center text-sm text-dm-text-muted py-8">
              No hay productos
            </p>
          ) : (
            products.map((p) => {
              const img = p.images?.find((i) => i.isCover) ?? p.images?.[0];
              return (
                <button
                  key={p.id}
                  onClick={() => { onSelect(p); onClose(); }}
                  className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-dm-bg text-left transition-colors"
                >
                  <div className="relative w-12 h-12 rounded overflow-hidden flex-shrink-0 bg-dm-bg">
                    {img ? (
                      <Image src={img.url} alt="" fill className="object-cover" />
                    ) : (
                      <div className="flex items-center justify-center h-full">
                        <Package className="h-5 w-5 text-dm-text-muted" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{p.title}</p>
                    <p className="text-xs text-dm-text-muted">{formatPrice(p.price)}</p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Componente principal ───────────────────────────────────────────────────────

export default function ShowcaseEditorPage() {
  const [slides, setSlides] = useState<Slide[]>([]);
  const [, setPresentationId] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, type: "ok" | "err" = "ok") => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg, type });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // ── Cargar slides ────────────────────────────────────────────────────────────

  const loadSlides = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/showcase/slides");
      if (!res.ok) throw new Error("Error al cargar diapositivas");
      const data = await res.json();
      setPresentationId(data.presentationId);
      setSlides(data.slides ?? []);

      // Obtener estado de publicación
      const pRes = await fetch("/api/showcase/publish");
      if (pRes.ok) {
        const pData = await pRes.json();
        setPublishedAt(pData.publishedAt ?? null);
      }
    } catch {
      showToast("Error al cargar diapositivas", "err");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { loadSlides(); }, [loadSlides]);

  // Avanzar vista previa cada 3s entre las diapositivas activas
  const activeSlides = slides.filter((s) => s.active);
  useEffect(() => {
    if (activeSlides.length <= 1) return;
    const t = setInterval(
      () => setPreviewIndex((i) => (i + 1) % activeSlides.length),
      3000
    );
    return () => clearInterval(t);
  }, [activeSlides.length]);

  // ── Drag & drop de orden ─────────────────────────────────────────────────────

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = slides.findIndex((s) => s.id === active.id);
    const newIndex = slides.findIndex((s) => s.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = [...slides];
    const [moved] = reordered.splice(oldIndex, 1);
    reordered.splice(newIndex, 0, moved);
    const withOrder = reordered.map((s, i) => ({ ...s, order: i }));
    setSlides(withOrder);

    try {
      const res = await fetch("/api/showcase/slides/reorder", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moves: withOrder.map((s) => ({ slideId: s.id, order: s.order })),
        }),
      });
      if (!res.ok) throw new Error("Error al guardar orden");
    } catch {
      showToast("Error al guardar orden", "err");
      setSlides(slides);
    }
  };

  // ── Toggle activo/inactivo ───────────────────────────────────────────────────

  const handleToggle = async (id: string) => {
    const slide = slides.find((s) => s.id === id);
    if (!slide) return;
    const newActive = !slide.active;

    setSlides((prev) =>
      prev.map((s) => (s.id === id ? { ...s, active: newActive } : s))
    );

    try {
      const res = await fetch(`/api/showcase/slides/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: newActive }),
      });
      if (!res.ok) throw new Error("Error al actualizar diapositiva");
    } catch {
      showToast("Error al actualizar diapositiva", "err");
      setSlides((prev) =>
        prev.map((s) => (s.id === id ? { ...s, active: !newActive } : s))
      );
    }
  };

  // ── Duración ─────────────────────────────────────────────────────────────────

  const handleDurationChange = async (id: string, durationMs: number) => {
    setSlides((prev) =>
      prev.map((s) => (s.id === id ? { ...s, durationMs } : s))
    );
    try {
      const res = await fetch(`/api/showcase/slides/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durationMs }),
      });
      if (!res.ok) throw new Error("Error al guardar duración");
    } catch {
      showToast("Error al guardar duración", "err");
    }
  };

  // ── Eliminar ─────────────────────────────────────────────────────────────────

  const handleDelete = async (id: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/showcase/slides/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setSlides((prev) => prev.filter((s) => s.id !== id));
      showToast("Diapositiva eliminada");
    } catch {
      showToast("Error al eliminar", "err");
    } finally {
      setSaving(false);
      setDeleteConfirm(null);
    }
  };

  // ── Subida de imágenes ────────────────────────────────────────────────────────

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;
      setUploading(true);

      try {
        const formData = new FormData();
        acceptedFiles.forEach((f) => formData.append("files", f));

        const uploadRes = await fetch("/api/showcase/images", {
          method: "POST",
          body: formData,
        });

        if (!uploadRes.ok) {
          const { error } = await uploadRes.json();
          showToast(error ?? "Error al subir imagen", "err");
          return;
        }

        const uploaded: { url: string; key: string; provider: string }[] =
          await uploadRes.json();

        // Crear slides para cada imagen subida
        for (const img of uploaded) {
          const slideRes = await fetch("/api/showcase/slides", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "image",
              imageUrl: img.url,
              imageKey: img.key,
              imageProvider: img.provider,
            }),
          });

          if (slideRes.ok) {
            const newSlide = await slideRes.json();
            setSlides((prev) => [...prev, newSlide]);
          }
        }

        showToast(
          uploaded.length === 1
            ? "Imagen agregada"
            : `${uploaded.length} imágenes agregadas`
        );
      } catch {
        showToast("Error al subir imágenes", "err");
      } finally {
        setUploading(false);
      }
    },
    [showToast]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "image/jpeg": [], "image/png": [], "image/webp": [] },
    maxSize: 2 * 1024 * 1024,
    multiple: true,
  });

  // ── Agregar producto ──────────────────────────────────────────────────────────

  const handleAddProduct = async (product: ProductOption) => {
    try {
      const res = await fetch("/api/showcase/slides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "product", productId: product.id }),
      });
      if (!res.ok) throw new Error();
      const newSlide = await res.json();
      setSlides((prev) => [...prev, newSlide]);
      showToast("Producto agregado");
    } catch {
      showToast("Error al agregar producto", "err");
    }
  };

  // ── Publicar ──────────────────────────────────────────────────────────────────

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const res = await fetch("/api/showcase/publish", { method: "POST" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPublishedAt(data.publishedAt);
      showToast("Presentación publicada");
    } catch {
      showToast("Error al publicar", "err");
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    setPublishing(true);
    try {
      const res = await fetch("/api/showcase/publish", { method: "DELETE" });
      if (!res.ok) throw new Error("Error al despublicar");
      setPublishedAt(null);
      showToast("Presentación despublicada");
    } catch {
      showToast("Error al despublicar", "err");
    } finally {
      setPublishing(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────────

  const previewSlide = activeSlides[previewIndex % Math.max(1, activeSlides.length)] ?? null;

  return (
    <div className="px-4 md:px-6 max-w-6xl mx-auto">
      <PageHeader
        title="TV"
        subtitle="Administra la presentación del escaparate"
        actions={
          <div className="flex items-center gap-2">
            {publishedAt ? (
              <>
                <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Publicada
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleUnpublish}
                  disabled={publishing}
                >
                  Despublicar
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                onClick={handlePublish}
                disabled={publishing || slides.length === 0}
                className="bg-dm-gold hover:bg-dm-gold-dark text-white"
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Tv2 className="h-4 w-4 mr-1" />
                )}
                Publicar
              </Button>
            )}
          </div>
        }
      />

      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-lg text-white text-sm font-medium transition-all ${
            toast.type === "ok" ? "bg-green-600" : "bg-red-600"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
          {toast.msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 pb-8">
        {/* Panel izquierdo: slides */}
        <div className="lg:col-span-3 space-y-4">
          {/* Zona de subida */}
          <div
            {...getRootProps()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              isDragActive
                ? "border-dm-gold bg-dm-gold/5"
                : "border-dm-border hover:border-dm-gold/50 hover:bg-dm-bg"
            }`}
          >
            <input {...getInputProps()} />
            {uploading ? (
              <div className="flex flex-col items-center gap-2 text-dm-text-muted">
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-sm">Subiendo…</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 text-dm-text-muted">
                <Upload className="h-8 w-8" />
                <p className="text-sm font-medium">
                  {isDragActive
                    ? "Suelta para subir"
                    : "Arrastra imágenes aquí o haz clic"}
                </p>
                <p className="text-xs">JPG, PNG, WebP · máx. 2 MB</p>
              </div>
            )}
          </div>

          {/* Botón agregar producto */}
          <Button
            variant="outline"
            className="w-full"
            onClick={() => setShowProductPicker(true)}
          >
            <Plus className="h-4 w-4 mr-2" />
            Agregar producto del catálogo
          </Button>

          {/* Lista de slides */}
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-dm-text-muted" />
            </div>
          ) : slides.length === 0 ? (
            <div className="text-center py-12 text-dm-text-muted">
              <Tv2 className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">Sin diapositivas. Sube una imagen o agrega un producto.</p>
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={slides.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {slides.map((slide) => (
                    <SortableSlide
                      key={slide.id}
                      slide={slide}
                      onToggle={handleToggle}
                      onDelete={(id) => setDeleteConfirm(id)}
                      onDurationChange={handleDurationChange}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Panel derecho: vista previa */}
        <div className="lg:col-span-2 space-y-3">
          <h2 className="text-sm font-semibold text-dm-text">
            Vista previa 16:9
          </h2>
          <SlidePreview slide={previewSlide} />
          <p className="text-xs text-dm-text-muted text-center">
            {activeSlides.length} diapositiva{activeSlides.length !== 1 ? "s" : ""} activa
            {activeSlides.length !== 1 ? "s" : ""}
            {activeSlides.length > 0 &&
              ` · ${Math.round(
                activeSlides.reduce((s, x) => s + x.durationMs, 0) / 1000
              )}s totales`}
          </p>

          {/* Indicador de publicación */}
          <div
            className={`rounded-lg p-3 text-xs ${
              publishedAt
                ? "bg-green-50 text-green-700 border border-green-200"
                : "bg-dm-bg text-dm-text-muted border border-dm-border"
            }`}
          >
            {publishedAt ? (
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
                <span>
                  Publicada el{" "}
                  {new Date(publishedAt).toLocaleString("es-MX", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 flex-shrink-0" />
                <span>Borrador — no visible en TV</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal selección de producto */}
      <ProductPickerModal
        open={showProductPicker}
        onClose={() => setShowProductPicker(false)}
        onSelect={handleAddProduct}
      />

      {/* Diálogo de confirmación de eliminación */}
      <Dialog
        open={deleteConfirm !== null}
        onOpenChange={() => setDeleteConfirm(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Eliminar diapositiva</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-dm-text-muted">
            ¿Confirmas que quieres eliminar esta diapositiva? Esta acción no se
            puede deshacer.
          </p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteConfirm && handleDelete(deleteConfirm)}
              disabled={saving}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Eliminar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
