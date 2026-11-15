"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Wand2, Save, Package } from "lucide-react";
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
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/utils";

interface Product {
  id: string;
  sku: string;
  title: string;
  price: number;
  category: string;
  description: string;
  images: { url: string; isCover: boolean }[];
  variants: { size?: string | null; color?: string | null }[];
}

interface Template {
  id: string;
  name: string;
  category: string;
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

  useEffect(() => {
    fetch("/api/products")
      .then((r) => r.json())
      .then(setProducts)
      .catch(console.error);

    fetch("/api/templates")
      .then((r) => r.json())
      .then(setTemplates)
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
          price: selectedProduct.price,
          description: selectedProduct.description,
          sizes,
          templateId: selectedTemplateId || null,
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

  const currentVariation =
    result && selectedVariation === "1"
      ? result.variation1
      : result && selectedVariation === "2"
      ? result.variation2
      : result;

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Generador de Textos</h1>
        <p className="text-gray-500 text-sm mt-1">
          Genera títulos y descripciones optimizadas con IA
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Configuration */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Configuración</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Buscar producto</Label>
                <Input
                  placeholder="Nombre o SKU..."
                  value={searchProduct}
                  onChange={(e) => setSearchProduct(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label>Seleccionar producto</Label>
                <Select value={selectedProductId} onValueChange={setSelectedProductId}>
                  <SelectTrigger>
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
                <Label>Plantilla (opcional)</Label>
                <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger>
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
              </div>

              <Button
                onClick={handleGenerate}
                disabled={!selectedProductId || generating}
                className="w-full"
              >
                <Wand2 className="h-4 w-4 mr-2" />
                {generating ? "Generando..." : "Generar texto"}
              </Button>
            </CardContent>
          </Card>

          {/* Product Preview */}
          {selectedProduct && (
            <Card>
              <CardHeader>
                <CardTitle>Vista previa del producto</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex gap-3">
                  <div className="w-16 h-16 bg-gray-100 rounded-lg overflow-hidden shrink-0">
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
                        <Package className="h-6 w-6 text-gray-300" />
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{selectedProduct.title}</p>
                    <p className="text-xs text-gray-400">{selectedProduct.sku}</p>
                    <p className="text-blue-600 font-bold text-sm mt-1">
                      {formatPrice(selectedProduct.price)}
                    </p>
                    {selectedProduct.variants.length > 0 && (
                      <p className="text-xs text-gray-500 mt-1">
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
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Resultado</CardTitle>
                  <div className="flex gap-1">
                    {(["main", "1", "2"] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => setSelectedVariation(v)}
                        className={`px-3 py-1 text-xs rounded-full font-medium transition-colors ${
                          selectedVariation === v
                            ? "bg-blue-600 text-white"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200"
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
                  <Label className="text-xs text-gray-500 uppercase tracking-wide">
                    Título ({currentVariation?.title?.length || 0}/100)
                  </Label>
                  <div className="mt-1 p-3 bg-gray-50 rounded-lg text-sm font-medium">
                    {currentVariation?.title}
                  </div>
                </div>

                <div>
                  <Label className="text-xs text-gray-500 uppercase tracking-wide">
                    Descripción ({currentVariation?.description?.length || 0} chars)
                  </Label>
                  <div className="mt-1 p-3 bg-gray-50 rounded-lg text-sm whitespace-pre-wrap">
                    {currentVariation?.description}
                  </div>
                </div>

                <Button
                  onClick={handleSaveDraft}
                  disabled={saving}
                  variant="outline"
                  className="w-full"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {saving ? "Guardando..." : "Guardar como borrador"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col items-center justify-center h-64 text-gray-400 border-2 border-dashed border-gray-200 rounded-lg">
              <Wand2 className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm">Selecciona un producto y haz clic en Generar</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
