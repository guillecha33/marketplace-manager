"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";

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

const DEFAULT_SEASONS = ["General", "Halloween", "Navidad", "Carnaval", "Primavera", "Verano"];

export default function NewProductPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [availableSeasons, setAvailableSeasons] = useState<string[]>(DEFAULT_SEASONS);
  const [form, setForm] = useState({
    sku: "",
    title: "",
    description: "",
    price: "",
    salePrice: "",
    costPrice: "",
    category: "Disfraces",
    status: "ACTIVE",
    stock: "0",
    season: "General",
    condition: "new",
  });

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.ok ? r.json() : null)
      .then((d: { categories: string[] } | null) => {
        if (!d) return;
        const extra = d.categories.filter((c) => !CATEGORIES.includes(c));
        if (extra.length > 0) setExtraCategories(extra);
      })
      .catch(() => {});
    fetch("/api/seasons")
      .then((r) => r.ok ? r.json() : null)
      .then((d: { seasons: string[] } | null) => {
        if (!d) return;
        const all = [...new Set([...DEFAULT_SEASONS, ...d.seasons])].sort((a, b) =>
          a === "General" ? -1 : b === "General" ? 1 : a.localeCompare(b)
        );
        setAvailableSeasons(all);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          price: parseFloat(form.price),
          salePrice: form.salePrice ? parseFloat(form.salePrice) : null,
          costPrice: form.costPrice ? parseFloat(form.costPrice) : null,
          stock: parseInt(form.stock),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al crear producto");
      }

      const product = await res.json();
      toast({ title: "Producto creado", description: `${product.title} agregado al catálogo` });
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
    <div className="p-6 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/catalog">
          <Button variant="outline" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nuevo Producto</h1>
          <p className="text-gray-500 text-sm">Agrega un producto al catálogo</p>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Información del producto</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="sku">SKU *</Label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        sku: autoSku(form.title, form.description, form.category),
                      })
                    }
                    className="text-xs text-blue-600 hover:text-blue-800"
                  >
                    Auto-generar
                  </button>
                </div>
                <Input
                  id="sku"
                  placeholder="Catrina-Halloween-2026"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  required
                />
                <p className="text-xs text-gray-400">Formato: PalabraClave-Temporada-Año</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="category">Categoría *</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm({ ...form, category: v })}
                >
                  <SelectTrigger id="category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...CATEGORIES, ...extraCategories].map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="title">Nombre del producto *</Label>
              <Input
                id="title"
                placeholder="Disfraz de Bruja Clásica"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Descripción</Label>
              <Textarea
                id="description"
                placeholder="Describe el producto..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={4}
              />
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label htmlFor="price">Precio (MXN) *</Label>
                <Input
                  id="price"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="350"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="salePrice">Precio oferta</Label>
                <Input
                  id="salePrice"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="300"
                  value={form.salePrice}
                  onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="costPrice">Costo</Label>
                <Input
                  id="costPrice"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Opcional"
                  value={form.costPrice}
                  onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="stock">Stock</Label>
                <Input
                  id="stock"
                  type="number"
                  min="0"
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="season">Temporada</Label>
                <Select
                  value={form.season}
                  onValueChange={(v) => setForm({ ...form, season: v })}
                >
                  <SelectTrigger id="season">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSeasons.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="status">Estado</Label>
                <Select
                  value={form.status}
                  onValueChange={(v) => setForm({ ...form, status: v })}
                >
                  <SelectTrigger id="status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">Activo</SelectItem>
                    <SelectItem value="PAUSED">Pausado</SelectItem>
                    <SelectItem value="SOLD">Vendido</SelectItem>
                    <SelectItem value="OUT_OF_STOCK">Sin stock</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="condition">Condición</Label>
                <Select
                  value={form.condition}
                  onValueChange={(v) => setForm({ ...form, condition: v })}
                >
                  <SelectTrigger id="condition">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">Nuevo</SelectItem>
                    <SelectItem value="used">Usado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Link href="/catalog">
                <Button type="button" variant="outline">
                  Cancelar
                </Button>
              </Link>
              <Button type="submit" disabled={loading}>
                {loading ? "Guardando..." : "Crear producto"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
