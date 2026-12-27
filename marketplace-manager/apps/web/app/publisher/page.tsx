"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Image from "next/image";
import {
  Copy,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Package,
  Send,
  Download,
  Share2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { formatPrice, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface Draft {
  id: string;
  title: string;
  description: string;
  platform?: string;
  generatedAt: string;
  product: {
    id: string;
    title: string;
    price: number;
    salePrice?: number | null;
    images: { url: string; isCover: boolean }[];
    listings: { status: string }[];
  };
  template?: { name: string } | null;
}

const PLATFORM_LABELS: Record<string, string> = {
  facebook: "Facebook",
  mercadolibre: "MercadoLibre",
  web: "Tienda Web",
  general: "General",
};

const PLATFORM_COLORS: Record<string, string> = {
  facebook: "bg-blue-100 text-blue-700",
  mercadolibre: "bg-yellow-100 text-yellow-800",
  web: "bg-green-100 text-green-700",
  general: "bg-gray-100 text-gray-700",
};

const PLATFORM_URLS: Record<string, { href: string; label: string }> = {
  facebook: { href: "https://www.facebook.com/marketplace/create/item", label: "Abrir Facebook Marketplace" },
  mercadolibre: { href: "https://www.mercadolibre.com.mx/publicar", label: "Abrir MercadoLibre" },
  web: { href: "https://www.disfracesmary.com/admin/products", label: "Abrir Admin Tienda" },
};

interface ActiveGroup {
  id: string;
  name: string;
  city: string;
  active: boolean;
}

export default function PublisherPage() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDraft, setSelectedDraft] = useState<Draft | null>(null);
  const [publishUrl, setPublishUrl] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sharingPhotos, setSharingPhotos] = useState(false);
  const [visiblePhoto, setVisiblePhoto] = useState(0);
  const [checklist, setChecklist] = useState({
    titleCopied: false,
    descCopied: false,
    photosReady: false,
    priceVerified: false,
  });
  const [activeGroups, setActiveGroups] = useState<ActiveGroup[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(new Set());
  const photoScrollRef = useRef<HTMLDivElement>(null);

  const fetchDrafts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/drafts");
      if (!res.ok) throw new Error("Error al cargar borradores");
      const data = await res.json();
      setDrafts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDrafts();
    fetch("/api/groups")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: ActiveGroup[]) => {
        const list = Array.isArray(data) ? data : [];
        setActiveGroups(list.filter((g) => g.active));
      })
      .catch(() => {});
  }, [fetchDrafts]);

  // Preseleccionar borrador al llegar desde la cola (productId + platform en URL)
  useEffect(() => {
    if (drafts.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const productId = params.get("productId");
    const platform = params.get("platform");
    if (!productId) return;
    // Buscar borrador que coincida con producto y plataforma
    const match = drafts.find(
      (d) => d.product.id === productId && (!platform || d.platform === platform)
    ) || drafts.find((d) => d.product.id === productId);
    if (match && !selectedDraft) handleSelectDraft(match);
  }, [drafts]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectDraft = (draft: Draft) => {
    setSelectedDraft(draft);
    setPublishUrl("");
    setVisiblePhoto(0);
    setSelectedGroups(new Set());
    setChecklist({ titleCopied: false, descCopied: false, photosReady: false, priceVerified: false });
  };

  const toggleGroup = (groupId: string) => {
    setSelectedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${label} copiado`, duration: 3000 });
      if (label === "Título") setChecklist((c) => ({ ...c, titleCopied: true }));
      if (label === "Descripción") setChecklist((c) => ({ ...c, descCopied: true }));
    } catch {
      toast({ title: "Error al copiar", variant: "destructive", duration: 3000 });
    }
  };

  const downloadImage = (url: string, index: number) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = `foto-${index + 1}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setChecklist((c) => ({ ...c, photosReady: true }));
  };

  const handleSharePhotos = async () => {
    if (!selectedDraft || sharingPhotos) return;
    const images = selectedDraft.product.images;

    setSharingPhotos(true);
    try {
      const files = await Promise.all(
        images.map(async (img, i) => {
          const res = await fetch(img.url);
          if (!res.ok) throw new Error(`Error al obtener imagen ${i + 1}`);
          const blob = await res.blob();
          const ext = blob.type.split("/")[1] || "jpg";
          return new File([blob], `disfracesmary-foto-${i + 1}.${ext}`, { type: blob.type });
        })
      );

      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files, title: selectedDraft.title });
        // Solo marcar si el share completó (no cancelado)
        setChecklist((c) => ({ ...c, photosReady: true }));
      } else {
        // Fallback: descarga individual (desktop o navegadores sin share de archivos)
        files.forEach((file) => {
          const url = URL.createObjectURL(file);
          const a = document.createElement("a");
          a.href = url;
          a.download = file.name;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        });
        setChecklist((c) => ({ ...c, photosReady: true }));
        toast({ title: "Fotos descargadas", description: "Revisa tu carpeta de descargas", duration: 4000 });
      }
    } catch (err) {
      const errName = (err as Error).name;
      // AbortError = usuario canceló el share sheet (Android/iOS) — no es un error
      // NotAllowedError = iOS Safari cancela con este nombre en algunos casos
      if (errName !== "AbortError" && errName !== "NotAllowedError") {
        toast({ title: "Error al compartir fotos", variant: "destructive", duration: 3000 });
      }
      // No marcar photosReady si el usuario canceló o hubo error
    } finally {
      setSharingPhotos(false);
    }
  };

  const handlePhotoScroll = () => {
    const el = photoScrollRef.current;
    if (!el) return;
    const index = Math.round(el.scrollLeft / el.clientWidth);
    setVisiblePhoto(index);
  };

  const draftPlatform = selectedDraft?.platform || "facebook";

  const handleConfirm = async () => {
    if (!selectedDraft) return;
    if (!publishUrl) {
      toast({ title: "Ingresa la URL de la publicación", variant: "destructive", duration: 3000 });
      return;
    }

    setConfirming(true);
    const isFb = draftPlatform === "facebook";
    try {
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedDraft.product.id,
          draftId: selectedDraft.id,
          fbUrl: isFb ? publishUrl : null,
          externalUrl: !isFb ? publishUrl : null,
          platform: draftPlatform,
          status: "PUBLISHED",
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        if (res.status === 409 && errorData?.duplicate) {
          toast({
            title: "Publicación duplicada",
            description: errorData.error || "Este producto ya está publicado en esta plataforma",
            variant: "destructive",
            duration: 5000,
          });
          setConfirming(false);
          return;
        }
        throw new Error("Error al confirmar");
      }

      const listing = await res.json() as { id: string };

      // Registrar en cada grupo seleccionado
      if (selectedGroups.size > 0) {
        await Promise.allSettled(
          Array.from(selectedGroups).map((groupId) =>
            fetch(`/api/listings/${listing.id}/share`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ groupId }),
            })
          )
        );
      }

      const groupCount = selectedGroups.size;
      toast({
        title: "¡Publicado!",
        description: groupCount > 0
          ? `Confirmado en ${groupCount} grupo${groupCount !== 1 ? "s" : ""}`
          : "La publicación fue confirmada correctamente",
        duration: 4000,
      });
      setSelectedDraft(null);
      setSelectedGroups(new Set());
      fetchDrafts();
    } catch {
      toast({ title: "Error", description: "No se pudo confirmar", variant: "destructive", duration: 3000 });
    } finally {
      setConfirming(false);
    }
  };

  const handleDeleteDraft = async (draftId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/drafts/${draftId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setDrafts((prev) => prev.filter((d) => d.id !== draftId));
      if (selectedDraft?.id === draftId) setSelectedDraft(null);
      toast({ title: "Borrador eliminado", duration: 2000 });
    } catch {
      toast({ title: "Error", description: "No se pudo eliminar el borrador", variant: "destructive", duration: 3000 });
    }
  };

  const [addingToQueue, setAddingToQueue] = useState(false);

  const handleAddToQueue = async () => {
    if (!selectedDraft) return;
    setAddingToQueue(true);
    try {
      const res = await fetch("/api/publish-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedDraft.product.id,
          draftId: selectedDraft.id,
          platform: draftPlatform,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        if (res.status === 409 && data?.duplicate) {
          toast({ title: "Ya en cola", description: data.error, variant: "destructive", duration: 4000 });
        } else {
          throw new Error();
        }
        return;
      }
      toast({ title: "Agregado a la cola", description: `${selectedDraft.product.title} será publicado en ${PLATFORM_LABELS[draftPlatform]}`, duration: 3000 });
    } catch {
      toast({ title: "Error", description: "No se pudo agregar a la cola", variant: "destructive", duration: 3000 });
    } finally {
      setAddingToQueue(false);
    }
  };

  const hasPublishedListing = selectedDraft?.product?.listings?.some(
    (l) => l.status === "PUBLISHED"
  );

  const coverImage = selectedDraft?.product?.images?.find((i) => i.isCover);
  // canShareFiles: true solo si el navegador soporta share de archivos (Android Chrome 75+, iOS Safari 15.4+)
  // En desktop Chrome: navigator.share existe pero canShare({ files }) devuelve false → fallback descarga
  const canShareFiles =
    typeof navigator !== "undefined" &&
    "share" in navigator &&
    "canShare" in navigator &&
    navigator.canShare({ files: [new File([], "test.jpg", { type: "image/jpeg" })] });

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Preparador"
        subtitle="Prepara y confirma tus publicaciones en múltiples canales"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Draft list */}
        <div>
          <h2 className="text-label mb-3">
            Borradores pendientes ({drafts.length})
          </h2>

          {loading ? (
            <div className="text-center text-dm-text-muted py-8 text-sm">Cargando...</div>
          ) : drafts.length === 0 ? (
            <EmptyState
              icon={Send}
              title="No hay borradores"
              description="Genera textos primero desde el Generador."
            />
          ) : (
            <div className="space-y-2">
              {drafts.map((draft) => {
                const cover = draft.product?.images?.find((i) => i.isCover);
                const isSelected = selectedDraft?.id === draft.id;
                return (
                  <div
                    key={draft.id}
                    onClick={() => handleSelectDraft(draft)}
                    className={`p-3 border rounded-lg cursor-pointer transition-colors select-none ${
                      isSelected
                        ? "border-dm-gold bg-dm-surface-2"
                        : "border-dm-border active:border-dm-border-strong active:bg-dm-surface-2 bg-dm-surface"
                    }`}
                  >
                    <div className="flex gap-3 items-start">
                      <div className="w-12 h-12 bg-dm-bg rounded-lg overflow-hidden shrink-0 border border-dm-border">
                        {cover ? (
                          <Image
                            src={cover.url}
                            alt={draft.product.title}
                            width={48}
                            height={48}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Package className="h-4 w-4 text-dm-border-strong" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-dm-text-muted">{draft.product.title}</p>
                        <p className="text-sm font-medium text-dm-text line-clamp-1">{draft.title}</p>
                        <div className="flex items-center gap-1.5 mt-1">
                          <p className="text-xs text-dm-text-muted">
                            {formatDate(draft.generatedAt)}
                            {draft.template && ` · ${draft.template.name}`}
                          </p>
                          {draft.platform && draft.platform !== "facebook" && (
                            <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${PLATFORM_COLORS[draft.platform] || PLATFORM_COLORS.general}`}>
                              {PLATFORM_LABELS[draft.platform] || draft.platform}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={(e) => handleDeleteDraft(draft.id, e)}
                        className="shrink-0 p-1 text-dm-text-muted hover:text-red-500 transition-colors"
                        title="Eliminar borrador"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Preparation panel */}
        <div>
          {selectedDraft ? (
            <Card className="card-base shadow-none">
              <CardHeader>
                <CardTitle className="text-dm-text text-base">Panel de preparación</CardTitle>
                {hasPublishedListing && (
                  <div className="flex items-center gap-2 text-dm-warning bg-amber-50 p-2 rounded-lg text-sm border border-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Este producto ya tiene una publicación activa</span>
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Product info */}
                <div className="flex gap-3 p-3 bg-dm-bg rounded-lg border border-dm-border">
                  <div className="w-14 h-14 bg-dm-surface-2 rounded-lg overflow-hidden shrink-0">
                    {coverImage ? (
                      <Image
                        src={coverImage.url}
                        alt={selectedDraft.product.title}
                        width={56}
                        height={56}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Package className="h-5 w-5 text-dm-border-strong" />
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="font-medium text-sm text-dm-text">{selectedDraft.product.title}</p>
                    <p className="text-dm-gold font-bold">
                      {formatPrice(selectedDraft.product.price)}
                    </p>
                    {selectedDraft.product.salePrice && (
                      <p className="text-dm-success text-sm">
                        Oferta: {formatPrice(selectedDraft.product.salePrice)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-label">Título</Label>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-dm-border text-dm-text-muted active:text-dm-text active:bg-dm-surface-2 h-11 px-3"
                      onClick={() => copyToClipboard(selectedDraft.title, "Título")}
                    >
                      <Copy className="h-4 w-4 mr-1.5" />
                      Copiar título
                    </Button>
                  </div>
                  <div className="p-3 bg-dm-bg rounded-lg text-sm font-medium text-dm-text border border-dm-border">
                    {selectedDraft.title}
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-label">Descripción</Label>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-dm-border text-dm-text-muted active:text-dm-text active:bg-dm-surface-2 h-11 px-3"
                      onClick={() => copyToClipboard(selectedDraft.description, "Descripción")}
                    >
                      <Copy className="h-4 w-4 mr-1.5" />
                      Copiar descripción
                    </Button>
                  </div>
                  <div className="p-3 bg-dm-bg rounded-lg text-sm whitespace-pre-wrap max-h-40 overflow-y-auto text-dm-text border border-dm-border">
                    {selectedDraft.description}
                  </div>
                </div>

                {/* Photos */}
                {selectedDraft.product.images.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <Label className="text-label">
                        Fotos ({selectedDraft.product.images.length})
                      </Label>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-dm-border text-dm-text-muted active:text-dm-text active:bg-dm-surface-2 h-11 px-3"
                        onClick={handleSharePhotos}
                        disabled={sharingPhotos}
                      >
                        {canShareFiles ? (
                          <>
                            <Share2 className="h-4 w-4 mr-1.5" />
                            {sharingPhotos ? "Compartiendo..." : "Compartir fotos"}
                          </>
                        ) : (
                          <>
                            <Download className="h-4 w-4 mr-1.5" />
                            {sharingPhotos ? "Descargando..." : "Descargar fotos"}
                          </>
                        )}
                      </Button>
                    </div>

                    {/* Photo carousel with snap */}
                    <div
                      ref={photoScrollRef}
                      onScroll={handlePhotoScroll}
                      className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory"
                      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                    >
                      {selectedDraft.product.images.map((img, i) => (
                        <div key={i} className="relative shrink-0 snap-start group">
                          <Image
                            src={img.url}
                            alt={`Foto ${i + 1}`}
                            width={88}
                            height={88}
                            className="w-22 h-22 object-cover rounded-lg border border-dm-border"
                            style={{ width: 88, height: 88 }}
                          />
                          {/* Download overlay per photo */}
                          <button
                            onClick={() => downloadImage(img.url, i)}
                            className="absolute inset-0 flex items-end justify-center pb-1.5 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-active:opacity-100 rounded-lg transition-opacity"
                            aria-label={`Descargar foto ${i + 1}`}
                          >
                            <Download className="h-4 w-4 text-white drop-shadow" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Dot indicators */}
                    {selectedDraft.product.images.length > 1 && (
                      <div className="flex justify-center gap-1.5 mt-2">
                        {selectedDraft.product.images.map((_, i) => (
                          <div
                            key={i}
                            className={`rounded-full transition-all ${
                              i === visiblePhoto
                                ? "w-2.5 h-2.5 bg-dm-gold"
                                : "w-1.5 h-1.5 bg-dm-border-strong"
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Checklist */}
                <div className="space-y-3 p-3 bg-dm-bg rounded-lg border border-dm-border">
                  <p className="text-label">Checklist</p>
                  {[
                    { key: "titleCopied", label: "Título copiado" },
                    { key: "descCopied", label: "Descripción copiada" },
                    { key: "photosReady", label: "Fotos compartidas o guardadas en el celular" },
                    { key: "priceVerified", label: "Precio verificado" },
                  ].map(({ key, label }) => (
                    <div key={key} className="flex items-center gap-3">
                      <Checkbox
                        id={key}
                        checked={checklist[key as keyof typeof checklist]}
                        onCheckedChange={(checked) =>
                          setChecklist((c) => ({ ...c, [key]: !!checked }))
                        }
                        className="w-5 h-5"
                      />
                      <label htmlFor={key} className="text-sm text-dm-text cursor-pointer select-none">
                        {label}
                      </label>
                    </div>
                  ))}
                </div>

                {/* Platform badge */}
                {draftPlatform !== "facebook" && (
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-2 py-1 rounded font-medium ${PLATFORM_COLORS[draftPlatform] || PLATFORM_COLORS.general}`}>
                      {PLATFORM_LABELS[draftPlatform] || draftPlatform}
                    </span>
                  </div>
                )}

                {/* Open platform */}
                {PLATFORM_URLS[draftPlatform] && (
                  <a
                    href={PLATFORM_URLS[draftPlatform].href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full h-11 rounded-md border border-dm-border text-dm-text-muted active:text-dm-text active:bg-dm-surface-2 text-sm font-medium transition-colors"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {PLATFORM_URLS[draftPlatform].label}
                  </a>
                )}

                {/* Publish URL */}
                <div className="space-y-2">
                  <Label htmlFor="publishUrl" className="text-dm-text-muted text-xs uppercase tracking-wide">
                    URL de la publicación
                  </Label>
                  <Input
                    id="publishUrl"
                    type="url"
                    inputMode="url"
                    placeholder={draftPlatform === "mercadolibre" ? "https://articulo.mercadolibre.com.mx/..." : draftPlatform === "web" ? "https://www.disfracesmary.com/..." : "https://www.facebook.com/marketplace/item/..."}
                    value={publishUrl}
                    onChange={(e) => setPublishUrl(e.target.value)}
                    className="input-base h-11 text-base"
                  />
                </div>

                {/* Groups */}
                {activeGroups.length > 0 && draftPlatform === "facebook" && (
                  <div className="space-y-2">
                    <Label className="text-dm-text-muted text-xs uppercase tracking-wide">
                      Grupos donde publicaste
                    </Label>
                    <div className="space-y-1.5">
                      {activeGroups.map((group) => (
                        <label
                          key={group.id}
                          className="flex items-center gap-2.5 py-1.5 px-2 rounded-lg hover:bg-dm-bg cursor-pointer select-none"
                        >
                          <Checkbox
                            checked={selectedGroups.has(group.id)}
                            onCheckedChange={() => toggleGroup(group.id)}
                          />
                          <span className="text-sm text-dm-text">
                            {group.name}
                            {group.city && (
                              <span className="text-dm-text-muted text-xs ml-1">· {group.city}</span>
                            )}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="flex gap-2">
                  <Button
                    onClick={handleAddToQueue}
                    disabled={addingToQueue}
                    variant="outline"
                    className="flex-1 h-12 border-dm-border text-dm-text text-sm font-medium"
                  >
                    <Package className="h-4 w-4 mr-2" />
                    {addingToQueue ? "Agregando..." : "Agregar a cola"}
                  </Button>
                  <Button
                    onClick={handleConfirm}
                    disabled={confirming || !publishUrl}
                    className="flex-1 h-12 bg-dm-gold active:bg-dm-gold-dark text-white border-0 text-base font-semibold"
                  >
                    <CheckCircle2 className="h-5 w-5 mr-2" />
                    {confirming ? "Confirmando..." : "Confirmar"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <EmptyState
              icon={Package}
              title="Selecciona un borrador para preparar"
            />
          )}
        </div>
      </div>
    </div>
  );
}
