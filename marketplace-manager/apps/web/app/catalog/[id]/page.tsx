"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Trash2, Plus, X, GripVertical, Wand2, ExternalLink, AlertTriangle, Share2 } from "lucide-react";
import { useDropzone } from "react-dropzone";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { LISTING_STATUS_LABELS, LISTING_STATUS_COLORS, formatDate } from "@/lib/utils";

function SortableImage({
  img,
  onDelete,
}: {
  img: ProductImage;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: img.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="relative group flex-shrink-0 w-24 h-24 rounded-lg overflow-hidden border border-gray-200"
    >
      <Image
        src={img.url}
        alt="Producto"
        width={96}
        height={96}
        className="w-full h-full object-cover"
      />
      {img.isCover && (
        <span className="absolute top-0.5 left-0.5 bg-blue-600 text-white text-xs px-1 py-0.5 rounded leading-none">
          Portada
        </span>
      )}
      <div
        {...listeners}
        {...attributes}
        className="absolute bottom-0.5 left-1/2 -translate-x-1/2 bg-black/40 text-white rounded p-0.5 cursor-grab opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <GripVertical className="h-3 w-3" />
      </div>
      <button
        onClick={() => onDelete(img.id)}
        className="absolute top-0.5 right-0.5 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

const CATEGORIES = [
  "Disfraces",
  "Accesorios",
  "Decoración",
  "Calzado",
  "Maquillaje",
  "Pelucas",
  "General",
];

const DEFAULT_SEASONS = ["General", "Halloween", "Navidad", "Carnaval", "Primavera", "Verano"];

interface ProductVariant {
  id: string;
  size?: string | null;
  color?: string | null;
  stock: number;
  sku?: string | null;
}

interface ProductImage {
  id: string;
  url: string;
  isCover: boolean;
  order: number;
}

interface ProductListing {
  id: string;
  status: string;
  fbUrl?: string | null;
  externalUrl?: string | null;
  platform?: string;
  createdAt: string;
  draft?: { title: string } | null;
}

interface Product {
  id: string;
  sku: string;
  title: string;
  description: string;
  price: number;
  salePrice?: number | null;
  costPrice?: number | null;
  category: string;
  status: string;
  stock: number;
  season: string;
  deletedAt?: string | null;
  reservedStock?: number;
  availableStock?: number;
  images: ProductImage[];
  variants: ProductVariant[];
  listings?: ProductListing[];
}

export default function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [localImages, setLocalImages] = useState<ProductImage[]>([]);
  const [product, setProduct] = useState<Product | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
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
    lowStockThreshold: "3",
    season: "General",
    condition: "new",
  });
  const [extraSeasons, setExtraSeasons] = useState<string[]>([]);
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [addingNewSeason, setAddingNewSeason] = useState(false);
  const [newSeasonText, setNewSeasonText] = useState("");
  const [newVariant, setNewVariant] = useState({ size: "", color: "", stock: "0", sku: "" });

  const fetchProduct = useCallback(async () => {
    try {
      const res = await fetch(`/api/products/${id}`);
      if (!res.ok) {
        throw new Error(res.status === 404 ? "Producto no encontrado" : "Error al cargar el producto");
      }
      const data = await res.json();
      setProduct(data);
      setLocalImages(data.images ?? []);
      setForm({
        sku: data.sku,
        title: data.title,
        description: data.description,
        price: data.price.toString(),
        salePrice: data.salePrice?.toString() || "",
        costPrice: data.costPrice?.toString() || "",
        category: data.category,
        status: data.status,
        stock: data.stock.toString(),
        lowStockThreshold: (data.lowStockThreshold ?? 3).toString(),
        season: data.season || "General",
        condition: data.condition || "new",
      });
      // Cargar temporadas y categorías personalizadas de la BD
      fetch("/api/seasons")
        .then((r) => r.ok ? r.json() : null)
        .then((d: { seasons: string[] } | null) => {
          if (!d) return;
          const custom = d.seasons.filter((s) => !DEFAULT_SEASONS.includes(s));
          if (custom.length > 0) setExtraSeasons(custom);
        })
        .catch(() => {});
      fetch("/api/categories")
        .then((r) => r.ok ? r.json() : null)
        .then((d: { categories: string[] } | null) => {
          if (!d) return;
          const extra = d.categories.filter((c) => !CATEGORIES.includes(c));
          if (extra.length > 0) setExtraCategories(extra);
        })
        .catch(() => {});
    } catch (err) {
      console.error(err);
      toast({ title: "Error", description: "No se pudo cargar el producto", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchProduct();
  }, [fetchProduct]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(`/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          price: parseFloat(form.price),
          salePrice: form.salePrice ? parseFloat(form.salePrice) : null,
          costPrice: form.costPrice ? parseFloat(form.costPrice) : null,
          stock: parseInt(form.stock),
          lowStockThreshold: parseInt(form.lowStockThreshold) || 3,
          season: form.season,
        }),
      });

      if (!res.ok) throw new Error("Error al guardar");
      toast({ title: "Guardado", description: "Producto actualizado correctamente" });
      fetchProduct();
    } catch {
      toast({ title: "Error", description: "No se pudo guardar", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("¿Eliminar este producto?")) return;
    try {
      const res = await fetch(`/api/products/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error al eliminar");
      toast({ title: "Eliminado", description: "Producto eliminado" });
      router.push("/catalog");
    } catch {
      toast({ title: "Error", description: "No se pudo eliminar", variant: "destructive" });
    }
  };

  const handleRestore = async () => {
    if (!confirm("¿Restaurar este producto?")) return;
    try {
      const res = await fetch(`/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      });
      if (!res.ok) throw new Error("Error al restaurar");
      toast({ title: "Restaurado", description: "El producto está activo nuevamente" });
      await fetchProduct();
    } catch {
      toast({ title: "Error", description: "No se pudo restaurar", variant: "destructive" });
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "image/*": [] },
    onDrop: async (files) => {
      setUploading(true);
      try {
        const formData = new FormData();
        files.forEach((f) => formData.append("files", f));
        const res = await fetch(`/api/products/${id}/images`, {
          method: "POST",
          body: formData,
        });
        if (!res.ok) throw new Error("Error al subir");
        toast({ title: "Imágenes subidas" });
        fetchProduct();
      } catch {
        toast({ title: "Error", description: "No se pudieron subir las imágenes", variant: "destructive" });
      } finally {
        setUploading(false);
      }
    },
  });

  const handleDeleteImage = async (imageId: string) => {
    try {
      const res = await fetch(`/api/products/${id}/images?imageId=${imageId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error al eliminar imagen");
      fetchProduct();
    } catch {
      toast({ title: "Error", description: "No se pudo eliminar la imagen", variant: "destructive" });
    }
  };

  const handleDeleteVariant = async (variantId: string) => {
    try {
      const res = await fetch(`/api/products/${id}/variants?variantId=${variantId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      fetchProduct();
    } catch {
      toast({ title: "Error", description: "No se pudo eliminar variante", variant: "destructive" });
    }
  };

  const handleAddVariant = async () => {
    try {
      const res = await fetch(`/api/products/${id}/variants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newVariant,
          stock: parseInt(newVariant.stock),
        }),
      });
      if (!res.ok) throw new Error();
      setNewVariant({ size: "", color: "", stock: "0", sku: "" });
      fetchProduct();
    } catch {
      toast({ title: "Error", description: "No se pudo agregar variante", variant: "destructive" });
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = localImages.findIndex((img) => img.id === active.id);
    const newIndex = localImages.findIndex((img) => img.id === over.id);
    const reordered = arrayMove(localImages, oldIndex, newIndex);
    setLocalImages(reordered);

    setReordering(true);
    try {
      const moves = reordered.map((img, idx) => ({ imageId: img.id, order: idx }));
      const res = await fetch(`/api/products/${id}/images`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moves }),
      });
      if (!res.ok) throw new Error("Error al guardar orden");
      toast({ title: "Orden guardado" });
    } catch {
      toast({ title: "Error", description: "No se pudo guardar el orden", variant: "destructive" });
      fetchProduct();
    } finally {
      setReordering(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-48 text-gray-400">
        Cargando...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="p-6">
        <p className="text-gray-500">Producto no encontrado</p>
        <Link href="/catalog">
          <Button variant="outline" className="mt-4">
            Volver al catálogo
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Link href="/catalog">
            <Button variant="outline" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{product.title}</h1>
            <p className="text-gray-400 text-sm">{product.sku}</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className="border-green-300 text-green-700 hover:bg-green-50"
            onClick={() => {
              const text = `${product.title}\nPrecio: $${product.salePrice ?? product.price} MXN\n${product.stock > 0 ? "Disponible" : "Agotado"}\n\nDisfraces Mary`;
              const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
              window.open(url, "_blank");
            }}
          >
            <Share2 className="h-4 w-4 mr-1.5" />
            WhatsApp
          </Button>
          <Link href={`/generator?productId=${id}`}>
            <Button variant="outline" size="sm" className="border-dm-border text-dm-text-muted hover:text-dm-text">
              <Wand2 className="h-4 w-4 mr-1.5" />
              Generar
            </Button>
          </Link>
          {product.deletedAt ? (
            <Button variant="outline" size="sm" onClick={handleRestore} className="border-green-500 text-green-700 hover:bg-green-50">
              Restaurar producto
            </Button>
          ) : (
            <Button variant="destructive" size="sm" onClick={handleDelete}>
              <Trash2 className="h-4 w-4 mr-2" />
              Eliminar
            </Button>
          )}
        </div>
      </div>

      {product.deletedAt && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          Este producto fue eliminado el {new Date(product.deletedAt).toLocaleDateString("es-MX")}. Puedes restaurarlo para que vuelva a estar activo en el catálogo.
        </div>
      )}

      {/* Alerta de margen negativo */}
      {product.costPrice != null && product.costPrice > 0 && (() => {
        const effectivePrice = product.salePrice ?? product.price;
        const margin = effectivePrice - product.costPrice;
        return margin < 0 ? (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              <strong>Margen negativo:</strong> Este producto se vende a ${effectivePrice.toFixed(2)} pero cuesta ${product.costPrice.toFixed(2)}.
              Pérdida de ${Math.abs(margin).toFixed(2)} por unidad.
            </span>
          </div>
        ) : null;
      })()}

      <Tabs defaultValue="info">
        <TabsList className="mb-6">
          <TabsTrigger value="info">Información</TabsTrigger>
          <TabsTrigger value="photos">Fotos ({product.images.length})</TabsTrigger>
          <TabsTrigger value="variants">Variantes ({product.variants.length})</TabsTrigger>
          <TabsTrigger value="listings">Publicaciones ({product.listings?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="price-history">Historial</TabsTrigger>
          <TabsTrigger value="channels">Canales</TabsTrigger>
          <TabsTrigger value="inventory">Inventario</TabsTrigger>
        </TabsList>

        <TabsContent value="info">
          <form onSubmit={handleSubmit}>
            <Card>
              <CardContent className="space-y-4 pt-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sku">SKU</Label>
                    <Input
                      id="sku"
                      value={form.sku}
                      onChange={(e) => setForm({ ...form, sku: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Categoría</Label>
                    <Select
                      value={form.category}
                      onValueChange={(v) => setForm({ ...form, category: v })}
                    >
                      <SelectTrigger>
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
                  <Label>Temporada</Label>
                  <div className="flex gap-2">
                    {addingNewSeason ? (
                      <form
                        className="flex gap-2 flex-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = newSeasonText.trim();
                          const all = [...DEFAULT_SEASONS, ...extraSeasons];
                          if (name && !all.map((s) => s.toLowerCase()).includes(name.toLowerCase())) {
                            setExtraSeasons((prev) => [...prev, name]);
                          }
                          if (name) setForm({ ...form, season: name });
                          setAddingNewSeason(false);
                          setNewSeasonText("");
                        }}
                      >
                        <Input
                          autoFocus
                          value={newSeasonText}
                          onChange={(e) => setNewSeasonText(e.target.value)}
                          placeholder="Nueva temporada"
                          className="flex-1"
                        />
                        <Button type="submit" size="sm" variant="outline">✓</Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => { setAddingNewSeason(false); setNewSeasonText(""); }}
                        >✕</Button>
                      </form>
                    ) : (
                      <>
                        <Select
                          value={form.season}
                          onValueChange={(v) => setForm({ ...form, season: v })}
                        >
                          <SelectTrigger className="flex-1">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[...DEFAULT_SEASONS, ...extraSeasons].map((s) => (
                              <SelectItem key={s} value={s}>{s}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setAddingNewSeason(true)}
                          title="Nueva temporada"
                        >+</Button>
                      </>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Nombre</Label>
                  <Input
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Descripción</Label>
                  <Textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={4}
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>Precio (MXN)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price}
                      onChange={(e) => setForm({ ...form, price: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Precio oferta</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.salePrice}
                      onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Costo</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Opcional"
                      value={form.costPrice}
                      onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Stock</Label>
                    <Input
                      type="number"
                      min="0"
                      value={form.stock}
                      onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="space-y-1">
                    <Label className="text-xs text-gray-500">Alerta stock bajo (≤)</Label>
                    <Input
                      type="number"
                      min="0"
                      className="w-20 h-8 text-sm"
                      value={form.lowStockThreshold}
                      onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                    />
                  </div>
                  {parseInt(form.stock) <= parseInt(form.lowStockThreshold) && parseInt(form.lowStockThreshold) > 0 && (
                    <span className="text-xs text-amber-600 font-medium">
                      ⚠ Stock bajo ({form.stock} ≤ {form.lowStockThreshold})
                    </span>
                  )}
                </div>
                {form.costPrice && form.price && parseFloat(form.costPrice) > 0 && (() => {
                  const cost = parseFloat(form.costPrice);
                  const price = parseFloat(form.price);
                  const sale = form.salePrice ? parseFloat(form.salePrice) : null;
                  const effective = sale && sale > 0 ? sale : price;
                  const profit = effective - cost;
                  const marginPct = cost > 0 ? (profit / cost) * 100 : 0;
                  const markupPct = cost > 0 ? (profit / effective) * 100 : 0;
                  const stock = parseInt(form.stock) || 0;
                  return (
                    <div className="p-3 bg-gray-50 rounded-lg border space-y-2">
                      <p className="text-xs font-medium text-gray-500 uppercase">Simulador de rentabilidad</p>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                        <div>
                          <p className="text-xs text-gray-400">Costo</p>
                          <p className="text-sm font-semibold">${cost.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400">Venta</p>
                          <p className="text-sm font-semibold">${effective.toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400">Utilidad/ud</p>
                          <p className={`text-sm font-bold ${profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                            ${profit.toFixed(2)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400">Margen</p>
                          <p className={`text-sm font-bold ${marginPct >= 0 ? "text-green-600" : "text-red-600"}`}>
                            {marginPct.toFixed(1)}%
                          </p>
                        </div>
                      </div>
                      {stock > 0 && (
                        <div className="flex justify-between text-xs text-gray-500 pt-1 border-t">
                          <span>Utilidad potencial ({stock} uds): <strong className={profit >= 0 ? "text-green-600" : "text-red-600"}>${(profit * stock).toFixed(2)}</strong></span>
                          <span>Inversión: <strong>${(cost * stock).toFixed(2)}</strong></span>
                        </div>
                      )}
                      {sale && sale > 0 && (
                        <p className="text-xs text-gray-400">
                          Descuento: {((1 - sale / price) * 100).toFixed(0)}% · Markup sobre venta: {markupPct.toFixed(1)}%
                        </p>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Estado</Label>
                    <Select
                      value={form.status}
                      onValueChange={(v) => setForm({ ...form, status: v })}
                    >
                      <SelectTrigger>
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
                    <Label>Condición</Label>
                    <Select
                      value={form.condition}
                      onValueChange={(v) => setForm({ ...form, condition: v })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">Nuevo</SelectItem>
                        <SelectItem value="used">Usado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saving}>
                    {saving ? "Guardando..." : "Guardar cambios"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>
        </TabsContent>

        <TabsContent value="photos">
          <Card>
            <CardHeader>
              <CardTitle>Fotos del producto</CardTitle>
            </CardHeader>
            <CardContent>
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors mb-4 ${
                  isDragActive ? "border-blue-500 bg-blue-50" : "border-gray-300 hover:border-gray-400"
                }`}
              >
                <input {...getInputProps()} />
                {uploading ? (
                  <p className="text-gray-500">Subiendo imágenes...</p>
                ) : isDragActive ? (
                  <p className="text-blue-600">Suelta las imágenes aquí</p>
                ) : (
                  <div>
                    <p className="text-gray-500">Arrastra imágenes aquí o haz clic para seleccionar</p>
                    <p className="text-xs text-gray-400 mt-1">PNG, JPG, WebP</p>
                  </div>
                )}
              </div>

              {localImages.length > 0 && (
                <div className="mb-4">
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    Ordenar fotos{reordering ? " (guardando...)" : ""}
                  </p>
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={localImages.map((img) => img.id)}
                      strategy={horizontalListSortingStrategy}
                    >
                      <div className="flex gap-3 overflow-x-auto pb-2">
                        {localImages.map((img) => (
                          <SortableImage
                            key={img.id}
                            img={img}
                            onDelete={handleDeleteImage}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                  <p className="text-xs text-gray-400 mt-1">Arrastra las fotos para cambiar el orden</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="variants">
          <Card>
            <CardHeader>
              <CardTitle>Variantes</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3 mb-6">
                {product.variants.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg"
                  >
                    {v.size && (
                      <span className="text-sm font-medium">Talla: {v.size}</span>
                    )}
                    {v.color && (
                      <span className="text-sm font-medium">Color: {v.color}</span>
                    )}
                    <span className="text-sm text-gray-500">Stock: {v.stock}</span>
                    {v.sku && (
                      <span className="text-xs text-gray-400">SKU: {v.sku}</span>
                    )}
                    <button
                      onClick={() => handleDeleteVariant(v.id)}
                      className="ml-auto text-gray-400 hover:text-red-500 transition-colors p-1"
                      title="Eliminar variante"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                {product.variants.length === 0 && (
                  <p className="text-gray-400 text-sm text-center py-4">
                    No hay variantes
                  </p>
                )}
              </div>

              <div className="border-t pt-4">
                <h3 className="text-sm font-medium mb-3">Agregar variante</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <Label className="text-xs">Talla</Label>
                    <Input
                      placeholder="S, M, L..."
                      value={newVariant.size}
                      onChange={(e) => setNewVariant({ ...newVariant, size: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Color</Label>
                    <Input
                      placeholder="Negro, Rojo..."
                      value={newVariant.color}
                      onChange={(e) => setNewVariant({ ...newVariant, color: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Stock</Label>
                    <Input
                      type="number"
                      min="0"
                      value={newVariant.stock}
                      onChange={(e) => setNewVariant({ ...newVariant, stock: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button size="sm" onClick={handleAddVariant} className="w-full">
                      <Plus className="h-4 w-4 mr-1" />
                      Agregar
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="listings">
          <Card>
            <CardHeader>
              <CardTitle>Historial de publicaciones</CardTitle>
            </CardHeader>
            <CardContent>
              {!product.listings || product.listings.length === 0 ? (
                <p className="text-sm text-gray-500 py-4 text-center">
                  Este producto no tiene publicaciones registradas.
                </p>
              ) : (
                <div className="space-y-3">
                  {product.listings.map((listing) => (
                    <div
                      key={listing.id}
                      className="flex items-center justify-between gap-3 p-3 border border-dm-border rounded-lg"
                    >
                      <div className="flex-1 min-w-0">
                        {listing.draft?.title ? (
                          <p className="text-sm font-medium text-dm-text truncate">{listing.draft.title}</p>
                        ) : (
                          <p className="text-sm text-dm-text-muted italic">Sin borrador</p>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <p className="text-xs text-dm-text-muted">{formatDate(listing.createdAt)}</p>
                          {listing.platform && listing.platform !== "facebook" && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                              {listing.platform === "mercadolibre" ? "ML" : listing.platform === "web" ? "Web" : listing.platform}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            LISTING_STATUS_COLORS[listing.status] || "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {LISTING_STATUS_LABELS[listing.status] || listing.status}
                        </span>
                        {(listing.fbUrl || listing.externalUrl) && (
                          <a
                            href={listing.externalUrl || listing.fbUrl || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-dm-gold hover:text-dm-gold-dark"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="price-history">
          <PriceHistoryTab productId={id} />
        </TabsContent>

        <TabsContent value="channels">
          <ChannelPricesTab productId={id} basePrice={product.price} baseSalePrice={product.salePrice} costPrice={product.costPrice} />
        </TabsContent>

        <TabsContent value="inventory">
          <InventoryTab productId={id} currentStock={product.stock} reservedStock={product.reservedStock ?? 0} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── Componente de historial de inventario ──────────────────────────────────

interface InventoryMovement {
  id: string;
  type: string;
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  notes: string;
  reference: string;
  createdAt: string;
  createdBy: { name: string } | null;
}

const REASON_LABELS: Record<string, string> = {
  purchase: "Compra",
  sale: "Venta",
  return: "Devolución",
  adjustment: "Ajuste",
  damage: "Daño",
  initial: "Inicial",
  transfer: "Transferencia",
  sync: "Sincronización",
};

const TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  in: { label: "Entrada", color: "bg-green-100 text-green-700" },
  out: { label: "Salida", color: "bg-red-100 text-red-700" },
  adjustment: { label: "Ajuste", color: "bg-blue-100 text-blue-700" },
};

// ── Componente de historial de precios ─────────────────────────────────────

interface PriceHistoryEntry {
  id: string;
  price: number;
  salePrice: number | null;
  costPrice: number | null;
  source: string;
  createdAt: string;
  changedBy: { name: string } | null;
}

function PriceHistoryTab({ productId }: { productId: string }) {
  const [history, setHistory] = useState<PriceHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/products/${productId}/price-history?limit=30`)
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setHistory(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [productId]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Historial de precios</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-sm text-gray-400 py-4 text-center">Cargando...</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-gray-400 py-4 text-center">Sin cambios de precio registrados</p>
        ) : (
          <div className="space-y-1.5 max-h-96 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="flex items-center gap-3 text-sm py-2 px-2 rounded hover:bg-gray-50 border-b border-gray-100 last:border-0">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">${h.price.toFixed(2)}</span>
                    {h.salePrice && (
                      <span className="text-green-600 text-xs">Oferta: ${h.salePrice.toFixed(2)}</span>
                    )}
                    {h.costPrice && (
                      <span className="text-gray-400 text-xs">Costo: ${h.costPrice.toFixed(2)}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-400">
                    <span>{new Date(h.createdAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                    {h.changedBy && <span>por {h.changedBy.name}</span>}
                    <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">{h.source}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Componente de precios por canal ────────────────────────────────────────

interface ChannelPriceData {
  id: string;
  platform: string;
  price: number;
  salePrice: number | null;
}

interface CommissionData {
  platform: string;
  displayName: string;
  commissionPct: number;
  fixedFee: number;
  avgShippingCost: number;
}

const CHANNEL_LABELS: Record<string, string> = {
  facebook: "Facebook Marketplace",
  mercadolibre: "MercadoLibre",
  web: "Tienda Web",
  wholesale: "Mayoreo",
};

function ChannelPricesTab({
  productId,
  basePrice,
  baseSalePrice,
  costPrice,
}: {
  productId: string;
  basePrice: number;
  baseSalePrice?: number | null;
  costPrice?: number | null;
}) {
  const [channelPrices, setChannelPrices] = useState<ChannelPriceData[]>([]);
  const [commissions, setCommissions] = useState<CommissionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [editPlatform, setEditPlatform] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/channel-prices?productId=${productId}`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data) {
          setChannelPrices(data.prices || []);
          setCommissions(data.commissions || []);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [productId]);

  const handleSave = async () => {
    if (!editPlatform || !editPrice) return;
    setSaving(true);
    try {
      const res = await fetch("/api/channel-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          platform: editPlatform,
          price: parseFloat(editPrice),
        }),
      });
      if (!res.ok) throw new Error();
      const saved = await res.json();
      setChannelPrices((prev) => {
        const idx = prev.findIndex((p) => p.platform === editPlatform);
        if (idx >= 0) { prev[idx] = saved; return [...prev]; }
        return [...prev, saved];
      });
      setEditPlatform("");
      setEditPrice("");
      toast({ title: "Precio guardado" });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const platforms = ["facebook", "mercadolibre", "web", "wholesale"];
  const cost = costPrice ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Precios y rentabilidad por canal</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-gray-400 py-4 text-center">Cargando...</p>
        ) : (
          <>
            {/* Tabla de rentabilidad por canal */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 border-b">
                    <th className="text-left py-2">Canal</th>
                    <th className="text-right py-2">Precio</th>
                    <th className="text-right py-2">Comisión</th>
                    <th className="text-right py-2">Envío</th>
                    <th className="text-right py-2">Utilidad</th>
                    <th className="text-right py-2">Margen</th>
                  </tr>
                </thead>
                <tbody>
                  {platforms.map((platform) => {
                    const cp = channelPrices.find((p) => p.platform === platform);
                    const cm = commissions.find((c) => c.platform === platform);
                    const channelPrice = cp?.salePrice ?? cp?.price ?? baseSalePrice ?? basePrice;
                    const commission = cm ? (channelPrice * cm.commissionPct / 100) + cm.fixedFee : 0;
                    const shipping = cm?.avgShippingCost ?? 0;
                    const profit = channelPrice - cost - commission - shipping;
                    const marginPct = channelPrice > 0 ? (profit / channelPrice) * 100 : 0;

                    return (
                      <tr key={platform} className="border-b last:border-0">
                        <td className="py-2">
                          <span className="font-medium">{CHANNEL_LABELS[platform] || platform}</span>
                          {cp && <span className="ml-1 text-xs text-green-600">(personalizado)</span>}
                        </td>
                        <td className="text-right">${channelPrice.toFixed(2)}</td>
                        <td className="text-right text-gray-500">
                          {commission > 0 ? `$${commission.toFixed(2)}` : "—"}
                        </td>
                        <td className="text-right text-gray-500">
                          {shipping > 0 ? `$${shipping.toFixed(2)}` : "—"}
                        </td>
                        <td className={`text-right font-semibold ${profit >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {cost > 0 ? `$${profit.toFixed(2)}` : "—"}
                        </td>
                        <td className={`text-right ${marginPct >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {cost > 0 ? `${marginPct.toFixed(1)}%` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {cost === 0 && (
              <p className="text-xs text-amber-600">Registra el costo de adquisición para ver la rentabilidad real.</p>
            )}

            {/* Agregar/editar precio por canal */}
            <div className="p-3 bg-gray-50 rounded-lg border space-y-2">
              <p className="text-xs font-medium text-gray-500 uppercase">Establecer precio por canal</p>
              <div className="flex gap-2 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Canal</Label>
                  <select
                    value={editPlatform}
                    onChange={(e) => setEditPlatform(e.target.value)}
                    className="h-9 px-2 text-sm border rounded-md"
                  >
                    <option value="">Seleccionar...</option>
                    {platforms.map((p) => (
                      <option key={p} value={p}>{CHANNEL_LABELS[p]}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Precio</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-28 h-9"
                    placeholder={String(basePrice)}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                  />
                </div>
                <Button size="sm" onClick={handleSave} disabled={saving || !editPlatform || !editPrice} className="h-9">
                  {saving ? "..." : "Guardar"}
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function InventoryTab({ productId, currentStock, reservedStock = 0 }: { productId: string; currentStock: number; reservedStock?: number }) {
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [adjustStock, setAdjustStock] = useState("");
  const [adjustReason, setAdjustReason] = useState("adjustment");
  const [adjustNotes, setAdjustNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/products/${productId}/inventory`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data?.movements) setMovements(data.movements);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [productId]);

  const handleAdjust = async () => {
    if (!adjustStock) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/products/${productId}/inventory`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newStock: parseInt(adjustStock),
          reason: adjustReason,
          notes: adjustNotes,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setMovements((prev) => [data.movement, ...prev]);
      setAdjustStock("");
      setAdjustNotes("");
      toast({ title: "Stock ajustado", description: `${data.previousStock} → ${data.newStock}` });
    } catch {
      toast({ title: "Error", description: "No se pudo ajustar el stock", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-3">
          <span>Stock: {currentStock}</span>
          {reservedStock > 0 && (
            <span className="text-sm font-normal text-amber-600">
              ({reservedStock} reservado{reservedStock !== 1 ? "s" : ""} · {currentStock - reservedStock} disponible{currentStock - reservedStock !== 1 ? "s" : ""})
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Ajuste rápido */}
        <div className="p-3 bg-gray-50 rounded-lg border space-y-2">
          <p className="text-xs font-medium text-gray-500 uppercase">Ajuste rápido de stock</p>
          <div className="flex gap-2 items-end">
            <div className="space-y-1">
              <Label className="text-xs">Nuevo stock</Label>
              <Input
                type="number"
                min="0"
                placeholder={String(currentStock)}
                value={adjustStock}
                onChange={(e) => setAdjustStock(e.target.value)}
                className="w-24 h-9"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Razón</Label>
              <select
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="h-9 px-2 text-sm border rounded-md"
              >
                <option value="adjustment">Ajuste</option>
                <option value="purchase">Compra</option>
                <option value="sale">Venta</option>
                <option value="return">Devolución</option>
                <option value="damage">Daño</option>
                <option value="transfer">Transferencia</option>
              </select>
            </div>
            <div className="space-y-1 flex-1">
              <Label className="text-xs">Notas</Label>
              <Input
                placeholder="Opcional"
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                className="h-9"
              />
            </div>
            <Button size="sm" onClick={handleAdjust} disabled={saving || !adjustStock} className="h-9">
              {saving ? "..." : "Ajustar"}
            </Button>
          </div>
        </div>

        {/* Historial */}
        <div>
          <p className="text-xs font-medium text-gray-500 uppercase mb-2">Historial de movimientos</p>
          {loading ? (
            <p className="text-sm text-gray-400 py-4 text-center">Cargando...</p>
          ) : movements.length === 0 ? (
            <p className="text-sm text-gray-400 py-4 text-center">Sin movimientos registrados</p>
          ) : (
            <div className="space-y-1.5 max-h-80 overflow-y-auto">
              {movements.map((m) => {
                const typeConfig = TYPE_CONFIG[m.type] || TYPE_CONFIG.adjustment;
                return (
                  <div key={m.id} className="flex items-center gap-2 text-sm py-1.5 px-2 rounded hover:bg-gray-50">
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium shrink-0 ${typeConfig.color}`}>
                      {m.quantity > 0 ? "+" : ""}{m.quantity}
                    </span>
                    <span className="text-gray-500 text-xs shrink-0">{m.previousStock} → {m.newStock}</span>
                    <span className="text-xs text-gray-400">{REASON_LABELS[m.reason] || m.reason}</span>
                    {m.notes && <span className="text-xs text-gray-400 truncate">{m.notes}</span>}
                    <span className="text-xs text-gray-300 ml-auto shrink-0">
                      {new Date(m.createdAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
