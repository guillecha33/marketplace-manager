"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Camera, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";

const CATEGORIES = [
  "Disfraces",
  "Accesorios",
  "Decoración",
  "Calzado",
  "Maquillaje",
  "Pelucas",
  "General",
];

function autoSku(title: string, description: string, category: string): string {
  const word =
    title
      .split(/[\s|,\-\/]+/)
      .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, ""))
      .find((w) => w.length >= 3 && !/^\d+$/.test(w)) ?? category;

  const text = (title + " " + description).toLowerCase();
  let season = "General";
  if (text.includes("halloween") || text.includes("terror") || text.includes("muertos") || text.includes("catrina"))
    season = "Halloween";
  else if (text.includes("navidad") || text.includes("navideño") || text.includes("christmas"))
    season = "Navidad";
  else if (text.includes("carnaval")) season = "Carnaval";
  else if (text.includes("primavera")) season = "Primavera";
  else if (text.includes("verano")) season = "Verano";

  return `${word}-${season}-${new Date().getFullYear()}`;
}

export default function QuickAddPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [images, setImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [form, setForm] = useState({
    sku: "",
    title: "",
    description: "",
    price: "",
    salePrice: "",
    category: "Disfraces",
    status: "ACTIVE",
    stock: "1",
  });

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    const newImages = [...images, ...files].slice(0, 10);
    setImages(newImages);
    setPreviews(newImages.map((f) => URL.createObjectURL(f)));
  };

  const removeImage = (index: number) => {
    const newImages = images.filter((_, i) => i !== index);
    const newPreviews = previews.filter((_, i) => i !== index);
    setImages(newImages);
    setPreviews(newPreviews);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title) {
      toast({ title: "El nombre es requerido", variant: "destructive" });
      return;
    }
    if (!form.price || parseFloat(form.price) <= 0) {
      toast({ title: "Ingresa un precio válido", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      // Create product
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          price: parseFloat(form.price),
          salePrice: form.salePrice ? parseFloat(form.salePrice) : null,
          stock: parseInt(form.stock),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al crear producto");
      }

      const product = await res.json();

      // Upload images if any
      if (images.length > 0) {
        for (let i = 0; i < images.length; i++) {
          const formData = new FormData();
          formData.append("file", images[i]);
          formData.append("isCover", String(i === 0));
          await fetch(`/api/products/${product.id}/images`, {
            method: "POST",
            body: formData,
          }).catch(() => {});
        }
      }

      toast({ title: "¡Producto registrado!", description: product.title });
      router.push(`/catalog/${product.id}`);
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-padding max-w-lg mx-auto">
      <PageHeader
        title="Registrar producto"
        subtitle="Flujo rápido desde móvil"
        actions={
          <Link href="/catalog">
            <Button variant="outline" size="sm" className="border-dm-border text-dm-text-muted hover:text-dm-text">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Volver
            </Button>
          </Link>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Fotos */}
        <div className="card-base p-4 space-y-3">
          <p className="text-sm font-medium text-dm-text">Fotos</p>
          <div className="flex flex-wrap gap-2">
            {previews.map((src, i) => (
              <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-dm-border">
                <img src={src} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                {i === 0 && (
                  <span className="absolute top-0 left-0 text-[9px] bg-dm-gold text-white px-1 py-0.5 rounded-br-md">
                    Portada
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  className="absolute top-1 right-1 w-5 h-5 bg-dm-error text-white rounded-full flex items-center justify-center"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
            {images.length < 10 && (
              <label className="w-20 h-20 rounded-lg border-2 border-dashed border-dm-border flex flex-col items-center justify-center cursor-pointer hover:border-dm-gold transition-colors">
                <Camera className="h-5 w-5 text-dm-text-muted" />
                <span className="text-[10px] text-dm-text-muted mt-1">Agregar</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  capture="environment"
                  className="hidden"
                  onChange={handleImageChange}
                />
              </label>
            )}
          </div>
        </div>

        {/* Datos básicos */}
        <div className="card-base p-4 space-y-4">
          <p className="text-sm font-medium text-dm-text">Información</p>

          <div className="space-y-1.5">
            <Label htmlFor="title" className="text-dm-text-muted text-xs">Nombre *</Label>
            <Input
              id="title"
              placeholder="Ej. Disfraz de Bruja Clásica"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-base"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="sku" className="text-dm-text-muted text-xs">SKU</Label>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, sku: autoSku(form.title, form.description, form.category) })}
                  className="text-[10px] text-dm-gold hover:text-dm-gold-dark font-medium"
                >
                  Auto
                </button>
              </div>
              <Input
                id="sku"
                placeholder="Catrina-2026"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="input-base"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category" className="text-dm-text-muted text-xs">Categoría</Label>
              <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                <SelectTrigger id="category" className="border-dm-border h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description" className="text-dm-text-muted text-xs">Descripción</Label>
            <Textarea
              id="description"
              placeholder="Detalles del producto..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-base resize-none"
              rows={3}
            />
          </div>
        </div>

        {/* Precio y stock */}
        <div className="card-base p-4 space-y-4">
          <p className="text-sm font-medium text-dm-text">Precio y stock</p>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="price" className="text-dm-text-muted text-xs">Precio *</Label>
              <Input
                id="price"
                type="number"
                min="0"
                step="0.01"
                placeholder="350"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="input-base"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="salePrice" className="text-dm-text-muted text-xs">Oferta</Label>
              <Input
                id="salePrice"
                type="number"
                min="0"
                step="0.01"
                placeholder="300"
                value={form.salePrice}
                onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                className="input-base"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stock" className="text-dm-text-muted text-xs">Stock</Label>
              <Input
                id="stock"
                type="number"
                min="0"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="input-base"
              />
            </div>
          </div>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="w-full bg-dm-gold hover:bg-dm-gold-dark text-white border-0 shadow-dm-sm h-11 text-base font-medium"
        >
          <Plus className="h-5 w-5 mr-2" />
          {loading ? "Registrando..." : "Registrar producto"}
        </Button>
      </form>
    </div>
  );
}
