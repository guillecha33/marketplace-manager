"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus,
  Copy,
  Pencil,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Tag,
  Zap,
  Clock,
  Archive,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface Promotion {
  id: string;
  name: string;
  description: string;
  type: string;
  value: number;
  code: string | null;
  active: boolean;
  startsAt: string;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
  scope: string;
  scopeCategory: string;
  productCount: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

interface Product {
  id: string;
  title: string;
  sku: string;
  price: number;
  category: string;
}

interface Category {
  category: string;
  count: number;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatValue(type: string, value: number): string {
  if (type === "percentage") return `${value}%`;
  return `$${value.toFixed(2)}`;
}

function scopeLabel(scope: string, category: string): string {
  if (scope === "all") return "Todos";
  if (scope === "category") return category || "Categoría";
  return "Productos";
}

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  active: { label: "Activa", className: "bg-green-100 text-green-800" },
  scheduled: { label: "Programada", className: "bg-blue-100 text-blue-800" },
  expired: { label: "Expirada", className: "bg-gray-100 text-gray-600" },
  paused: { label: "Pausada", className: "bg-yellow-100 text-yellow-800" },
};

// ── Componente principal ─────────────────────────────────────────────────────

export default function PromotionsPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [editPromo, setEditPromo] = useState<Promotion | null>(null);
  const [deletePromo, setDeletePromo] = useState<Promotion | null>(null);

  // Stats
  const [stats, setStats] = useState({ active: 0, scheduled: 0, expired: 0, totalUses: 0 });

  const fetchPromotions = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (search) params.set("search", search);

    fetch(`/api/promotions?${params}`)
      .then((r) => r.json())
      .then((data) => {
        const items: Promotion[] = data.promotions ?? [];
        setPromotions(items);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);

        // Compute stats from full list
        let active = 0,
          scheduled = 0,
          expired = 0,
          totalUses = 0;
        for (const p of items) {
          if (p.status === "active") active++;
          else if (p.status === "scheduled") scheduled++;
          else if (p.status === "expired") expired++;
          totalUses += p.uses;
        }
        setStats({ active, scheduled, expired, totalUses });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search]);

  useEffect(() => {
    fetchPromotions();
  }, [fetchPromotions]);

  // Filter by status client-side for simplicity
  const filtered = statusFilter
    ? promotions.filter((p) => p.status === statusFilter)
    : promotions;

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
  };

  const handleToggleActive = async (promo: Promotion) => {
    await fetch(`/api/promotions/${promo.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !promo.active }),
    });
    fetchPromotions();
  };

  const handleDelete = async () => {
    if (!deletePromo) return;
    await fetch(`/api/promotions/${deletePromo.id}`, { method: "DELETE" });
    setDeletePromo(null);
    fetchPromotions();
  };

  return (
    <div className="px-4 md:px-6 pb-6 max-w-7xl mx-auto">
      <PageHeader
        title="Promociones"
        subtitle="Gestiona descuentos y códigos promocionales"
        actions={
          <Button
            className="bg-dm-gold text-white hover:bg-dm-gold/90"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4 mr-1" />
            Nueva promoción
          </Button>
        }
      />

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Activas"
          value={stats.active}
          icon={<Zap className="h-4 w-4" />}
        />
        <StatCard
          label="Programadas"
          value={stats.scheduled}
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Expiradas"
          value={stats.expired}
          icon={<Archive className="h-4 w-4" />}
        />
        <StatCard
          label="Total usos"
          value={stats.totalUses}
          icon={<Tag className="h-4 w-4" />}
        />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between mb-4">
        <div className="flex gap-2 flex-1 w-full sm:w-auto">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
            <Input
              placeholder="Buscar promociones..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter || "all"}
            onValueChange={(v) => setStatusFilter(v === "all" ? "" : v)}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="active">Activas</SelectItem>
              <SelectItem value="scheduled">Programadas</SelectItem>
              <SelectItem value="expired">Expiradas</SelectItem>
              <SelectItem value="paused">Pausadas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Tipo/Valor</TableHead>
              <TableHead className="hidden md:table-cell">Código</TableHead>
              <TableHead className="hidden lg:table-cell">Alcance</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right hidden md:table-cell">Usos</TableHead>
              <TableHead className="hidden lg:table-cell">Vigencia</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={8}>
                    <div className="h-5 bg-dm-surface-2 rounded animate-pulse" />
                  </TableCell>
                </TableRow>
              ))
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-dm-text-muted py-8">
                  {search || statusFilter
                    ? "No se encontraron promociones con esos filtros"
                    : "No hay promociones creadas aún"}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((promo) => {
                const statusCfg = STATUS_CONFIG[promo.status] ?? STATUS_CONFIG.expired;
                return (
                  <TableRow key={promo.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium text-sm text-dm-text truncate max-w-[200px]">
                          {promo.name}
                        </span>
                        {promo.description && (
                          <span className="text-xs text-dm-text-muted truncate max-w-[200px]">
                            {promo.description}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-semibold text-dm-gold">
                        {formatValue(promo.type, promo.value)}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {promo.code ? (
                        <span className="font-mono text-xs bg-dm-surface-2 px-2 py-0.5 rounded">
                          {promo.code}
                        </span>
                      ) : (
                        <span className="text-xs text-dm-text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="text-xs text-dm-text-muted">
                        {scopeLabel(promo.scope, promo.scopeCategory)}
                        {promo.scope === "products" && promo.productCount > 0 && (
                          <> ({promo.productCount})</>
                        )}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "text-xs px-2 py-0.5 rounded-full font-medium",
                          statusCfg.className
                        )}
                      >
                        {statusCfg.label}
                      </span>
                    </TableCell>
                    <TableCell className="text-right hidden md:table-cell">
                      <span className="text-sm">
                        {promo.uses}
                        {promo.maxUses !== null && (
                          <span className="text-dm-text-muted">/{promo.maxUses}</span>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-dm-text-muted">
                      <div>
                        {new Date(promo.startsAt).toLocaleDateString("es-MX")}
                        {promo.expiresAt && (
                          <> — {new Date(promo.expiresAt).toLocaleDateString("es-MX")}</>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {promo.code && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleCopyCode(promo.code!)}
                            title="Copiar código"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleToggleActive(promo)}
                          title={promo.active ? "Pausar" : "Activar"}
                        >
                          {promo.active ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setEditPromo(promo)}
                          title="Editar"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-500 hover:text-red-600"
                          onClick={() => setDeletePromo(promo)}
                          title="Eliminar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-dm-text-muted mt-4">
          <span>
            {total} promoción{total !== 1 ? "es" : ""} en total
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>
              {page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Create dialog */}
      <PromotionFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={fetchPromotions}
      />

      {/* Edit dialog */}
      {editPromo && (
        <PromotionFormDialog
          open={!!editPromo}
          onClose={() => setEditPromo(null)}
          onSaved={fetchPromotions}
          promotion={editPromo}
        />
      )}

      {/* Delete confirmation */}
      <Dialog open={!!deletePromo} onOpenChange={() => setDeletePromo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar promoción</DialogTitle>
            <DialogDescription>
              Se eliminará permanentemente la promoción{" "}
              <strong>{deletePromo?.name}</strong> y todas sus asociaciones de productos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletePromo(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-dm-text-muted mb-1">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="text-2xl font-bold text-dm-text">{value}</p>
    </Card>
  );
}

// ── Formulario de crear/editar promoción ─────────────────────────────────────

function PromotionFormDialog({
  open,
  onClose,
  onSaved,
  promotion,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  promotion?: Promotion;
}) {
  const isEdit = !!promotion;

  const [name, setName] = useState(promotion?.name ?? "");
  const [description, setDescription] = useState(promotion?.description ?? "");
  const [type, setType] = useState(promotion?.type ?? "percentage");
  const [value, setValue] = useState(promotion?.value?.toString() ?? "");
  const [code, setCode] = useState(promotion?.code ?? "");
  const [scope, setScope] = useState(promotion?.scope ?? "all");
  const [scopeCategory, setScopeCategory] = useState(promotion?.scopeCategory ?? "");
  const [startsAt, setStartsAt] = useState(
    promotion?.startsAt ? new Date(promotion.startsAt).toISOString().slice(0, 16) : ""
  );
  const [expiresAt, setExpiresAt] = useState(
    promotion?.expiresAt ? new Date(promotion.expiresAt).toISOString().slice(0, 16) : ""
  );
  const [maxUses, setMaxUses] = useState(promotion?.maxUses?.toString() ?? "");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Data for selects
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Fetch categories
  useEffect(() => {
    if (!open) return;
    fetch("/api/categories")
      .then((r) => r.json())
      .then((data) => setCategories(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [open]);

  // Fetch products when scope is "products"
  useEffect(() => {
    if (!open || scope !== "products") return;
    setLoadingProducts(true);
    fetch("/api/products?limit=100")
      .then((r) => r.json())
      .then((data) => {
        setProducts(data.products ?? []);
      })
      .catch(() => {})
      .finally(() => setLoadingProducts(false));
  }, [open, scope]);

  // Load existing product associations on edit
  useEffect(() => {
    if (!open || !promotion) return;
    fetch(`/api/promotions/${promotion.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.products) {
          setSelectedProductIds(data.products.map((p: { productId: string }) => p.productId));
        }
      })
      .catch(() => {});
  }, [open, promotion]);

  const handleGenerateCode = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let generated = "";
    for (let i = 0; i < 8; i++) {
      generated += chars[Math.floor(Math.random() * chars.length)];
    }
    setCode(generated);
  };

  const toggleProduct = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const numValue = parseFloat(value);
    if (isNaN(numValue) || numValue <= 0) {
      setError("El valor debe ser un número positivo");
      setSaving(false);
      return;
    }

    const body: Record<string, unknown> = {
      name,
      description,
      type,
      value: numValue,
      scope,
    };

    if (code) body.code = code.toUpperCase();
    else if (!isEdit) body.code = null;
    if (scope === "category") body.scopeCategory = scopeCategory;
    if (scope === "products") body.productIds = selectedProductIds;
    if (startsAt) body.startsAt = new Date(startsAt).toISOString();
    if (expiresAt) body.expiresAt = new Date(expiresAt).toISOString();
    else if (isEdit) body.expiresAt = null;
    if (maxUses) body.maxUses = parseInt(maxUses, 10);
    else if (isEdit) body.maxUses = null;

    try {
      const url = isEdit ? `/api/promotions/${promotion!.id}` : "/api/promotions";
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(
          typeof data.error === "string"
            ? data.error
            : Array.isArray(data.error)
              ? data.error.map((e: { message: string }) => e.message).join(", ")
              : "Error al guardar"
        );
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Editar promoción" : "Nueva promoción"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Modifica los campos de la promoción"
              : "Crea una nueva promoción o descuento"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Nombre */}
          <div>
            <Label htmlFor="promo-name">Nombre *</Label>
            <Input
              id="promo-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Descuento navideño"
              required
              className="mt-1"
            />
          </div>

          {/* Descripción */}
          <div>
            <Label htmlFor="promo-desc">Descripción</Label>
            <Input
              id="promo-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descripción opcional"
              className="mt-1"
            />
          </div>

          {/* Tipo + Valor */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Tipo *</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">Porcentaje</SelectItem>
                  <SelectItem value="fixed">Monto fijo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="promo-value">
                Valor * {type === "percentage" ? "(0-100)" : "(MXN)"}
              </Label>
              <Input
                id="promo-value"
                type="number"
                min="0.01"
                max={type === "percentage" ? "100" : undefined}
                step="0.01"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={type === "percentage" ? "20" : "50.00"}
                required
                className="mt-1"
              />
            </div>
          </div>

          {/* Código promocional */}
          <div>
            <Label htmlFor="promo-code">Código promocional</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                id="promo-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                placeholder="NAVIDAD2026"
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleGenerateCode}
                title="Generar código"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Alcance */}
          <div>
            <Label>Alcance</Label>
            <Select value={scope} onValueChange={setScope}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los productos</SelectItem>
                <SelectItem value="category">Categoría específica</SelectItem>
                <SelectItem value="products">Productos específicos</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Categoría (cuando scope=category) */}
          {scope === "category" && (
            <div>
              <Label>Categoría *</Label>
              <Select value={scopeCategory} onValueChange={setScopeCategory}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Seleccionar categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.category} value={c.category}>
                      {c.category} ({c.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Productos (cuando scope=products) */}
          {scope === "products" && (
            <div>
              <Label>
                Productos ({selectedProductIds.length} seleccionados)
              </Label>
              <div className="mt-1 border border-dm-border rounded-lg max-h-40 overflow-y-auto">
                {loadingProducts ? (
                  <div className="p-3 text-sm text-dm-text-muted">Cargando productos...</div>
                ) : products.length === 0 ? (
                  <div className="p-3 text-sm text-dm-text-muted">No hay productos</div>
                ) : (
                  products.map((p) => (
                    <label
                      key={p.id}
                      className="flex items-center gap-2 px-3 py-2 hover:bg-dm-bg cursor-pointer text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={selectedProductIds.includes(p.id)}
                        onChange={() => toggleProduct(p.id)}
                        className="rounded border-dm-border"
                      />
                      <span className="truncate">{p.title}</span>
                      <span className="text-xs text-dm-text-muted ml-auto">
                        {p.sku}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Fechas */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="promo-starts">Fecha inicio</Label>
              <Input
                id="promo-starts"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="promo-expires">Expiración</Label>
              <Input
                id="promo-expires"
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          {/* Máximo de usos */}
          <div>
            <Label htmlFor="promo-max-uses">Máximo de usos (opcional)</Label>
            <Input
              id="promo-max-uses"
              type="number"
              min="1"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Ilimitado"
              className="mt-1"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving || !name || !value}
              className="bg-dm-gold text-white hover:bg-dm-gold/90"
            >
              {saving ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear promoción"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
