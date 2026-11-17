"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import {
  Copy,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Package,
  Send,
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

export default function PublisherPage() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDraft, setSelectedDraft] = useState<Draft | null>(null);
  const [fbUrl, setFbUrl] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [checklist, setChecklist] = useState({
    titleCopied: false,
    descCopied: false,
    photosReady: false,
    priceVerified: false,
  });

  const fetchDrafts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/drafts");
      const data = await res.json();
      setDrafts(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDrafts();
  }, [fetchDrafts]);

  const handleSelectDraft = (draft: Draft) => {
    setSelectedDraft(draft);
    setFbUrl("");
    setChecklist({ titleCopied: false, descCopied: false, photosReady: false, priceVerified: false });
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${label} copiado` });
      if (label === "Título") setChecklist((c) => ({ ...c, titleCopied: true }));
      if (label === "Descripción") setChecklist((c) => ({ ...c, descCopied: true }));
    } catch {
      toast({ title: "Error al copiar", variant: "destructive" });
    }
  };

  const handleConfirm = async () => {
    if (!selectedDraft) return;
    if (!fbUrl) {
      toast({ title: "Ingresa la URL de Facebook", variant: "destructive" });
      return;
    }

    setConfirming(true);
    try {
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedDraft.product.id,
          draftId: selectedDraft.id,
          fbUrl,
          status: "PUBLISHED",
        }),
      });

      if (!res.ok) throw new Error("Error al confirmar");

      toast({ title: "¡Publicado!", description: "La publicación fue confirmada correctamente" });
      setSelectedDraft(null);
      fetchDrafts();
    } catch {
      toast({ title: "Error", description: "No se pudo confirmar", variant: "destructive" });
    } finally {
      setConfirming(false);
    }
  };

  const hasPublishedListing = selectedDraft?.product?.listings?.some(
    (l) => l.status === "PUBLISHED"
  );

  const coverImage = selectedDraft?.product?.images?.find((i) => i.isCover);

  const allChecked = Object.values(checklist).every(Boolean);

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Preparador"
        subtitle="Prepara y confirma tus publicaciones de Facebook Marketplace"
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
                    className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                      isSelected
                        ? "border-dm-gold bg-dm-surface-2"
                        : "border-dm-border hover:border-dm-border-strong bg-dm-surface"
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
                        <p className="text-xs text-dm-text-muted mt-1">
                          {formatDate(draft.generatedAt)}
                          {draft.template && ` · ${draft.template.name}`}
                        </p>
                      </div>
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
                      className="border-dm-border text-dm-text-muted hover:text-dm-text h-7"
                      onClick={() => copyToClipboard(selectedDraft.title, "Título")}
                    >
                      <Copy className="h-3 w-3 mr-1" />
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
                      className="border-dm-border text-dm-text-muted hover:text-dm-text h-7"
                      onClick={() => copyToClipboard(selectedDraft.description, "Descripción")}
                    >
                      <Copy className="h-3 w-3 mr-1" />
                      Copiar descripción
                    </Button>
                  </div>
                  <div className="p-3 bg-dm-bg rounded-lg text-sm whitespace-pre-wrap max-h-32 overflow-y-auto text-dm-text border border-dm-border">
                    {selectedDraft.description}
                  </div>
                </div>

                {/* Photos */}
                {selectedDraft.product.images.length > 0 && (
                  <div>
                    <Label className="text-label mb-2 block">
                      Fotos ({selectedDraft.product.images.length})
                    </Label>
                    <div className="flex gap-2 overflow-x-auto">
                      {selectedDraft.product.images.map((img, i) => (
                        <Image
                          key={i}
                          src={img.url}
                          alt={`Foto ${i + 1}`}
                          width={56}
                          height={56}
                          className="w-14 h-14 object-cover rounded-lg shrink-0 border border-dm-border"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Checklist */}
                <div className="space-y-2 p-3 bg-dm-bg rounded-lg border border-dm-border">
                  <p className="text-label mb-2">Checklist</p>
                  {[
                    { key: "titleCopied", label: "Título copiado" },
                    { key: "descCopied", label: "Descripción copiada" },
                    { key: "photosReady", label: "Fotos listas" },
                    { key: "priceVerified", label: "Precio verificado" },
                  ].map(({ key, label }) => (
                    <div key={key} className="flex items-center gap-2">
                      <Checkbox
                        id={key}
                        checked={checklist[key as keyof typeof checklist]}
                        onCheckedChange={(checked) =>
                          setChecklist((c) => ({ ...c, [key]: !!checked }))
                        }
                      />
                      <label htmlFor={key} className="text-sm text-dm-text cursor-pointer">
                        {label}
                      </label>
                    </div>
                  ))}
                </div>

                {/* Open FB */}
                <Button
                  variant="outline"
                  className="w-full border-dm-border text-dm-text-muted hover:text-dm-text"
                  onClick={() =>
                    window.open(
                      "https://www.facebook.com/marketplace/create/item",
                      "_blank"
                    )
                  }
                >
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Abrir Facebook Marketplace
                </Button>

                {/* FB URL */}
                <div className="space-y-2">
                  <Label htmlFor="fbUrl" className="text-dm-text-muted text-xs uppercase tracking-wide">
                    URL de la publicación en Facebook
                  </Label>
                  <Input
                    id="fbUrl"
                    placeholder="https://www.facebook.com/marketplace/item/..."
                    value={fbUrl}
                    onChange={(e) => setFbUrl(e.target.value)}
                    className="input-base"
                  />
                </div>

                {/* Confirm */}
                <Button
                  onClick={handleConfirm}
                  disabled={confirming || !fbUrl}
                  className="w-full bg-dm-gold hover:bg-dm-gold-dark text-white border-0"
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  {confirming ? "Confirmando..." : "Confirmar publicado"}
                </Button>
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
