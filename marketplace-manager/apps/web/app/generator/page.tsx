"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Wand2, Save, Package, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface Product {
  id: string;
  sku: string;
  title: string;
  price: number;
  category: string;
  condition?: "new" | "used";
  description: string;
  images: { url: string; isCover: boolean }[];
  variants: { size?: string | null; color?: string | null }[];
}

interface Template {
  id: string;
  name: string;
  category: string;
  platform?: string;
}

interface GenerateResult {
  title: string;
  description: string;
  variation1: { title: string; description: string };
  variation2: { title: string; description: string };
}

export default function GeneratorPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [searchProduct, setSearchProduct] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [selectedVariation, setSelectedVariation] = useState<"main" | "1" | "2">("main");
  const [showNewTemplate, setShowNewTemplate] = useState(false);
  const [newTplName, setNewTplName] = useState("");
  const [newTplTitle, setNewTplTitle] = useState("");
  const [newTplDesc, setNewTplDesc] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [platform, setPlatform] = useState<"facebook" | "mercadolibre" | "web" | "general">("facebook");

  useEffect(() => {
    // Pre-seleccionar producto si viene por query param (desde catalog/[id])
    const params = new URLSearchParams(window.location.search);
    const preselect = params.get("productId");
    if (preselect) setSelectedProductId(preselect);

    fetch("/api/products")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setProducts(Array.isArray(data) ? data : []))
      .catch(console.error);

    fetch("/api/templates")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setTemplates(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, []);

  const filteredProducts = products.filter(
    (p) =>
      p.title.toLowerCase().includes(searchProduct.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchProduct.toLowerCase())
  );

  const selectedProduct = products.find((p) => p.id === selectedProductId);

  const handleGenerate = async () => {
    if (!selectedProduct) {
      toast({ title: "Selecciona un producto", variant: "destructive" });
      return;
    }

    setGenerating(true);
    setResult(null);

    try {
      const sizes = selectedProduct.variants
        .map((v) => v.size)
        .filter(Boolean)
        .join(", ");

      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProduct.id,
          title: selectedProduct.title,
          category: selectedProduct.category,
          condition: selectedProduct.condition || "new",
          price: selectedProduct.price,
          description: selectedProduct.description,
          sizes,
          templateId: selectedTemplateId || null,
          platform,
        }),
      });

      if (!res.ok) throw new Error("Error al generar");
      const data = await res.json();
      setResult(data);
      setSelectedVariation("main");
    } catch {
      toast({ title: "Error", description: "No se pudo generar el texto", variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!result || !selectedProduct) return;
    setSaving(true);

    const variation =
      selectedVariation === "1"
        ? result.variation1
        : selectedVariation === "2"
        ? result.variation2
        : result;

    try {
      const res = await fetch("/api/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProduct.id,
          title: variation.title,
          description: variation.description,
          templateId: selectedTemplateId || null,
          platform,
        }),
      });

      if (!res.ok) throw new Error();
      toast({
        title: "Borrador guardado",
        description: "El texto fue guardado como borrador",
      });
    } catch {
      toast({ title: "Error", description: "No se pudo guardar el borrador", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!newTplName.trim() || !newTplTitle.trim() || !newTplDesc.trim()) return;
    setSavingTemplate(true);
    try {
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTplName.trim(),
          titleTpl: newTplTitle.trim(),
          descTpl: newTplDesc.trim(),
        }),
      });
      if (!res.ok) throw new Error();
      const tpl = await res.json() as Template;
      setTemplates((prev) => [tpl, ...prev]);
      setSelectedTemplateId(tpl.id);
      setNewTplName(""); setNewTplTitle(""); setNewTplDesc("");
      setShowNewTemplate(false);
      toast({ title: "Plantilla creada" });
    } catch {
      toast({ title: "Error", description: "No se pudo guardar la plantilla", variant: "destructive" });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!confirm("¿Eliminar esta plantilla?")) return;
    try {
      const res = await fetch(`/api/templates/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      if (selectedTemplateId === id) setSelectedTemplateId("");
      toast({ title: "Plantilla eliminada" });
    } catch {
      toast({ title: "Error", description: "No se pudo eliminar", variant: "destructive" });
    }
  };

  const currentVariation =
    result && selectedVariation === "1"
      ? result.variation1
      : result && selectedVariation === "2"
      ? result.variation2
      : result;

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Generador de Textos"
        subtitle="Genera títulos y descripciones optimizadas con IA"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Configuration */}
        <div className="space-y-4">
          <Card className="card-base shadow-none">
            <CardHeader>
              <CardTitle className="text-dm-text text-base">Configuración</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Buscar producto</Label>
                <Input
                  placeholder="Nombre o SKU..."
                  value={searchProduct}
                  onChange={(e) => setSearchProduct(e.target.value)}
                  className="input-base"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Seleccionar producto</Label>
                <Select value={selectedProductId} onValueChange={setSelectedProductId}>
                  <SelectTrigger className="border-dm-border">
                    <SelectValue placeholder="Elige un producto..." />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredProducts.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.sku} — {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Plataforma</Label>
                <Select value={platform} onValueChange={(v) => setPlatform(v as typeof platform)}>
                  <SelectTrigger className="border-dm-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="facebook">Facebook Marketplace</SelectItem>
                    <SelectItem value="mercadolibre">MercadoLibre</SelectItem>
                    <SelectItem value="web">Tienda Web</SelectItem>
                    <SelectItem value="general">General</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Plantilla (opcional)</Label>
                  <button
                    type="button"
                    onClick={() => setShowNewTemplate((v) => !v)}
                    className="flex items-center gap-1 text-xs text-dm-gold hover:text-dm-gold-dark"
                  >
                    <Plus className="h-3 w-3" />
                    Nueva
                  </button>
                </div>
                <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger className="border-dm-border">
                    <SelectValue placeholder="Sin plantilla" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin plantilla</SelectItem>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedTemplateId && selectedTemplateId !== "none" && (
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(selectedTemplateId)}
                    className="flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                    Eliminar plantilla seleccionada
                  </button>
                )}
                {showNewTemplate && (
                  <div className="mt-2 p-3 border border-dm-border rounded-lg bg-dm-bg space-y-2">
                    <Input
                      placeholder="Nombre de la plantilla"
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      className="input-base text-sm"
                    />
                    <Input
                      placeholder="Ejemplo de título"
                      value={newTplTitle}
                      onChange={(e) => setNewTplTitle(e.target.value)}
                      className="input-base text-sm"
                    />
                    <Textarea
                      placeholder="Ejemplo de descripción"
                      value={newTplDesc}
                      onChange={(e) => setNewTplDesc(e.target.value)}
                      rows={3}
                      className="input-base text-sm resize-none"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSaveTemplate}
                        disabled={savingTemplate || !newTplName.trim() || !newTplTitle.trim() || !newTplDesc.trim()}
                        className="bg-dm-gold hover:bg-dm-gold-dark text-white border-0 text-xs"
                      >
                        {savingTemplate ? "Guardando..." : "Guardar plantilla"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowNewTemplate(false)}
                        className="text-xs border-dm-border"
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <Button
                onClick={handleGenerate}
                disabled={!selectedProductId || generating}
                className="w-full bg-dm-gold hover:bg-dm-gold-dark text-white border-0"
              >
                <Wand2 className="h-4 w-4 mr-2" />
                {generating ? "Generando..." : "Generar texto"}
              </Button>
            </CardContent>
          </Card>

          {/* Product Preview */}
          {selectedProduct && (
            <Card className="card-base shadow-none">
              <CardHeader>
                <CardTitle className="text-dm-text text-base">Vista previa del producto</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex gap-3">
                  <div className="w-16 h-16 bg-dm-bg rounded-lg overflow-hidden shrink-0 border border-dm-border">
                    {selectedProduct.images.find((i) => i.isCover) ? (
                      <Image
                        src={selectedProduct.images.find((i) => i.isCover)!.url}
                        alt={selectedProduct.title}
                        width={64}
                        height={64}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Package className="h-6 w-6 text-dm-border-strong" />
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="font-medium text-sm text-dm-text">{selectedProduct.title}</p>
                    <p className="text-xs text-dm-text-muted">{selectedProduct.sku}</p>
                    {selectedProduct.condition === "used" && (
                      <span className="inline-flex mt-1 text-[10px] font-medium bg-amber-50 text-amber-800 px-1.5 py-0.5 rounded-full border border-amber-200">
                        Usado
                      </span>
                    )}
                    <p className="text-dm-gold font-bold text-sm mt-1">
                      {formatPrice(selectedProduct.price)}
                    </p>
                    {selectedProduct.variants.length > 0 && (
                      <p className="text-xs text-dm-text-muted mt-1">
                        Tallas:{" "}
                        {selectedProduct.variants.map((v) => v.size).filter(Boolean).join(", ")}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: Results */}
        <div>
          {result ? (
            <Card className="card-base shadow-none">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-dm-text text-base">Resultado</CardTitle>
                  <div className="flex gap-1">
                    {(["main", "1", "2"] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => setSelectedVariation(v)}
                        className={`px-3 py-1 text-xs rounded-full font-medium transition-colors ${
                          selectedVariation === v
                            ? "bg-dm-gold text-white"
                            : "bg-dm-bg text-dm-text-muted hover:bg-dm-surface-2"
                        }`}
                      >
                        {v === "main" ? "Principal" : `Variación ${v}`}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className="text-label">
                    Título ({currentVariation?.title?.length || 0}/100)
                  </Label>
                  <div className="mt-1 p-3 bg-dm-bg rounded-lg text-sm font-medium text-dm-text border border-dm-border">
                    {currentVariation?.title}
                  </div>
                </div>

                <div>
                  <Label className="text-label">
                    Descripción ({currentVariation?.description?.length || 0} chars)
                  </Label>
                  <div className="mt-1 p-3 bg-dm-bg rounded-lg text-sm whitespace-pre-wrap text-dm-text border border-dm-border">
                    {currentVariation?.description}
                  </div>
                </div>

                <Button
                  onClick={handleSaveDraft}
                  disabled={saving}
                  variant="outline"
                  className="w-full border-dm-border text-dm-text-muted hover:text-dm-text"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {saving ? "Guardando..." : "Guardar como borrador"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <EmptyState
              icon={Wand2}
              title="Selecciona un producto y haz clic en Generar"
              description="El resultado aparecerá aquí"
            />
          )}
        </div>
      </div>
    </div>
  );
}
