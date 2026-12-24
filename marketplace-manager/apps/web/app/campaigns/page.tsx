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
  Pencil,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Zap,
  Clock,
  CheckCircle2,
  DollarSign,
  ChevronDown,
  ChevronUp,
  QrCode,
  Tag,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface Campaign {
  id: string;
  name: string;
  description: string;
  season: string;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  budget: number | null;
  spent: number;
  notes: string;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

interface CampaignDetail extends Campaign {
  products: {
    id: string;
    productId: string;
    product: {
      id: string;
      title: string;
      price: number;
      salePrice: number | null;
      category: string;
      coverImage: string | null;
    } | null;
  }[];
}

interface Product {
  id: string;
  title: string;
  sku: string;
  price: number;
  category: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  draft: { label: "Borrador", className: "bg-gray-100 text-gray-700" },
  active: { label: "Activa", className: "bg-green-100 text-green-800" },
  paused: { label: "Pausada", className: "bg-yellow-100 text-yellow-800" },
  completed: { label: "Completada", className: "bg-blue-100 text-blue-800" },
};

const SEASON_CONFIG: Record<string, { label: string; emoji: string }> = {
  halloween: { label: "Halloween", emoji: "\u{1F383}" },
  navidad: { label: "Navidad", emoji: "\u{1F384}" },
  dia_muertos: { label: "Dia de Muertos", emoji: "\u{1F480}" },
  san_valentin: { label: "San Valentin", emoji: "\u{2764}\u{FE0F}" },
  regreso_clases: { label: "Regreso a clases", emoji: "\u{1F4DA}" },
  verano: { label: "Verano", emoji: "\u{2600}\u{FE0F}" },
  custom: { label: "Personalizada", emoji: "\u{1F4CC}" },
};

function formatCurrency(value: number): string {
  return `$${value.toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// ── Componente principal ─────────────────────────────────────────────────────

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [editCampaign, setEditCampaign] = useState<Campaign | null>(null);
  const [deleteCampaign, setDeleteCampaign] = useState<Campaign | null>(null);

  // Detail expansion
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Stats
  const [stats, setStats] = useState({ active: 0, scheduled: 0, completed: 0, totalBudget: 0 });

  const fetchCampaigns = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);

    fetch(`/api/campaigns?${params}`)
      .then((r) => r.json())
      .then((data) => {
        const items: Campaign[] = data.campaigns ?? [];
        setCampaigns(items);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);

        // Compute stats
        let active = 0,
          scheduled = 0,
          completed = 0,
          totalBudget = 0;
        for (const c of items) {
          if (c.status === "active") active++;
          else if (c.status === "draft" && c.startsAt && new Date(c.startsAt) > new Date())
            scheduled++;
          else if (c.status === "completed") completed++;
          totalBudget += c.budget ?? 0;
        }
        setStats({ active, scheduled, completed, totalBudget });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search, statusFilter]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  const handleExpand = async (campaignId: string) => {
    if (expandedId === campaignId) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    setExpandedId(campaignId);
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`);
      if (res.ok) {
        const data = await res.json();
        setDetail(data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleStatusChange = async (campaign: Campaign, newStatus: string) => {
    await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    fetchCampaigns();
  };

  const handleDelete = async () => {
    if (!deleteCampaign) return;
    await fetch(`/api/campaigns/${deleteCampaign.id}`, { method: "DELETE" });
    setDeleteCampaign(null);
    if (expandedId === deleteCampaign.id) {
      setExpandedId(null);
      setDetail(null);
    }
    fetchCampaigns();
  };

  return (
    <div className="px-4 md:px-6 pb-6 max-w-7xl mx-auto">
      <PageHeader
        title="Campanas"
        subtitle="Gestiona campanas de marketing por temporada"
        actions={
          <Button
            className="bg-dm-gold text-white hover:bg-dm-gold/90"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4 mr-1" />
            Nueva campana
          </Button>
        }
      />

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Activas" value={stats.active} icon={<Zap className="h-4 w-4" />} />
        <StatCard
          label="Programadas"
          value={stats.scheduled}
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Completadas"
          value={stats.completed}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Presupuesto total"
          value={formatCurrency(stats.totalBudget)}
          icon={<DollarSign className="h-4 w-4" />}
        />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between mb-4">
        <div className="flex gap-2 flex-1 w-full sm:w-auto">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
            <Input
              placeholder="Buscar campanas..."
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
            onValueChange={(v) => {
              setStatusFilter(v === "all" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="draft">Borrador</SelectItem>
              <SelectItem value="active">Activas</SelectItem>
              <SelectItem value="paused">Pausadas</SelectItem>
              <SelectItem value="completed">Completadas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <TableHead>Nombre</TableHead>
              <TableHead>Temporada</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="hidden md:table-cell text-right">Productos</TableHead>
              <TableHead className="hidden lg:table-cell text-right">Presupuesto</TableHead>
              <TableHead className="hidden lg:table-cell text-right">Gastado</TableHead>
              <TableHead className="hidden lg:table-cell">Vigencia</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={9}>
                    <div className="h-5 bg-dm-surface-2 rounded animate-pulse" />
                  </TableCell>
                </TableRow>
              ))
            ) : campaigns.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-dm-text-muted py-8">
                  {search || statusFilter
                    ? "No se encontraron campanas con esos filtros"
                    : "No hay campanas creadas aun"}
                </TableCell>
              </TableRow>
            ) : (
              campaigns.map((campaign) => {
                const statusCfg = STATUS_CONFIG[campaign.status] ?? STATUS_CONFIG.draft;
                const seasonCfg = SEASON_CONFIG[campaign.season] ?? SEASON_CONFIG.custom;
                const isExpanded = expandedId === campaign.id;

                return (
                  <>
                    <TableRow key={campaign.id} className="cursor-pointer hover:bg-dm-bg/50">
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => handleExpand(campaign.id)}
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium text-sm text-dm-text truncate max-w-[200px]">
                            {campaign.name}
                          </span>
                          {campaign.description && (
                            <span className="text-xs text-dm-text-muted truncate max-w-[200px]">
                              {campaign.description}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs bg-dm-surface-2 px-2 py-0.5 rounded-full">
                          {seasonCfg.emoji} {seasonCfg.label}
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
                      <TableCell className="hidden md:table-cell text-right text-sm">
                        {campaign.productCount}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-right text-sm">
                        {campaign.budget !== null ? formatCurrency(campaign.budget) : "—"}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-right text-sm">
                        {formatCurrency(campaign.spent)}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-xs text-dm-text-muted">
                        {formatDate(campaign.startsAt)}
                        {campaign.endsAt && <> — {formatDate(campaign.endsAt)}</>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {/* Status change buttons */}
                          {campaign.status === "draft" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-green-600 hover:text-green-700"
                              onClick={() => handleStatusChange(campaign, "active")}
                              title="Activar"
                            >
                              <Zap className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {campaign.status === "active" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-yellow-600 hover:text-yellow-700"
                              onClick={() => handleStatusChange(campaign, "paused")}
                              title="Pausar"
                            >
                              <Clock className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {campaign.status === "paused" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-green-600 hover:text-green-700"
                              onClick={() => handleStatusChange(campaign, "active")}
                              title="Reactivar"
                            >
                              <Zap className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {(campaign.status === "active" || campaign.status === "paused") && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-blue-600 hover:text-blue-700"
                              onClick={() => handleStatusChange(campaign, "completed")}
                              title="Completar"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setEditCampaign(campaign)}
                            title="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-500 hover:text-red-600"
                            onClick={() => setDeleteCampaign(campaign)}
                            title="Eliminar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>

                    {/* Expanded detail */}
                    {isExpanded && (
                      <TableRow key={`${campaign.id}-detail`}>
                        <TableCell colSpan={9} className="bg-dm-bg/30 p-4">
                          {loadingDetail ? (
                            <div className="text-sm text-dm-text-muted">Cargando detalles...</div>
                          ) : detail ? (
                            <CampaignDetailPanel campaign={detail} />
                          ) : (
                            <div className="text-sm text-dm-text-muted">
                              Error al cargar detalles
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </>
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
            {total} campana{total !== 1 ? "s" : ""} en total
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
      <CampaignFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={fetchCampaigns}
      />

      {/* Edit dialog */}
      {editCampaign && (
        <CampaignFormDialog
          open={!!editCampaign}
          onClose={() => setEditCampaign(null)}
          onSaved={() => {
            fetchCampaigns();
            if (expandedId === editCampaign.id) {
              // Refresh detail
              handleExpand(editCampaign.id);
            }
          }}
          campaign={editCampaign}
        />
      )}

      {/* Delete confirmation */}
      <Dialog open={!!deleteCampaign} onOpenChange={() => setDeleteCampaign(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar campana</DialogTitle>
            <DialogDescription>
              Se eliminara permanentemente la campana{" "}
              <strong>{deleteCampaign?.name}</strong> y todas sus asociaciones de productos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteCampaign(null)}>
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
  value: number | string;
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

// ── Campaign detail panel ───────────────────────────────────────────────────

function CampaignDetailPanel({ campaign }: { campaign: CampaignDetail }) {
  const budgetPercent =
    campaign.budget && campaign.budget > 0
      ? Math.min(100, Math.round((campaign.spent / campaign.budget) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Budget progress */}
      {campaign.budget !== null && campaign.budget > 0 && (
        <div>
          <div className="flex items-center justify-between text-sm mb-1">
            <span className="text-dm-text-muted">
              Presupuesto: {formatCurrency(campaign.spent)} / {formatCurrency(campaign.budget)}
            </span>
            <span className="font-medium text-dm-text">{budgetPercent}%</span>
          </div>
          <div className="w-full bg-dm-surface-2 rounded-full h-2">
            <div
              className={cn(
                "h-2 rounded-full transition-all",
                budgetPercent >= 90
                  ? "bg-red-500"
                  : budgetPercent >= 70
                    ? "bg-yellow-500"
                    : "bg-green-500"
              )}
              style={{ width: `${budgetPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Notes */}
      {campaign.notes && (
        <div className="text-sm text-dm-text-muted bg-dm-surface rounded p-3">
          {campaign.notes}
        </div>
      )}

      {/* Quick links */}
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={`/qr?campaign=${encodeURIComponent(campaign.name)}`}>
            <QrCode className="h-3.5 w-3.5 mr-1" />
            Crear QR para esta campana
          </a>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a href="/promotions">
            <Tag className="h-3.5 w-3.5 mr-1" />
            Crear promocion
          </a>
        </Button>
      </div>

      {/* Product grid */}
      {campaign.products.length > 0 ? (
        <div>
          <h4 className="text-sm font-medium text-dm-text mb-2">
            Productos ({campaign.products.length})
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {campaign.products.map((cp) =>
              cp.product ? (
                <div
                  key={cp.id}
                  className="bg-dm-surface border border-dm-border rounded-lg overflow-hidden"
                >
                  {cp.product.coverImage ? (
                    <div className="aspect-square bg-dm-surface-2">
                      <img
                        src={cp.product.coverImage}
                        alt={cp.product.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="aspect-square bg-dm-surface-2 flex items-center justify-center">
                      <Megaphone className="h-6 w-6 text-dm-text-muted" />
                    </div>
                  )}
                  <div className="p-2">
                    <p className="text-xs font-medium text-dm-text truncate">
                      {cp.product.title}
                    </p>
                    <p className="text-xs text-dm-gold font-semibold">
                      {formatCurrency(cp.product.salePrice ?? cp.product.price)}
                    </p>
                  </div>
                </div>
              ) : null
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-dm-text-muted">Sin productos asociados</p>
      )}
    </div>
  );
}

// ── Formulario de crear/editar campana ──────────────────────────────────────

function CampaignFormDialog({
  open,
  onClose,
  onSaved,
  campaign,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  campaign?: Campaign;
}) {
  const isEdit = !!campaign;

  const [name, setName] = useState(campaign?.name ?? "");
  const [description, setDescription] = useState(campaign?.description ?? "");
  const [season, setSeason] = useState(campaign?.season ?? "custom");
  const [startsAt, setStartsAt] = useState(
    campaign?.startsAt ? new Date(campaign.startsAt).toISOString().slice(0, 16) : ""
  );
  const [endsAt, setEndsAt] = useState(
    campaign?.endsAt ? new Date(campaign.endsAt).toISOString().slice(0, 16) : ""
  );
  const [budget, setBudget] = useState(campaign?.budget?.toString() ?? "");
  const [notes, setNotes] = useState(campaign?.notes ?? "");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Product picker
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productSearch, setProductSearch] = useState("");

  // Fetch products for picker
  useEffect(() => {
    if (!open) return;
    setLoadingProducts(true);
    fetch("/api/products?limit=100")
      .then((r) => r.json())
      .then((data) => setProducts(data.products ?? []))
      .catch(() => {})
      .finally(() => setLoadingProducts(false));
  }, [open]);

  // Load existing product associations on edit
  useEffect(() => {
    if (!open || !campaign) return;
    fetch(`/api/campaigns/${campaign.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.products) {
          setSelectedProductIds(
            data.products.map((p: { productId: string }) => p.productId)
          );
        }
      })
      .catch(() => {});
  }, [open, campaign]);

  const toggleProduct = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const filteredProducts = productSearch
    ? products.filter(
        (p) =>
          p.title.toLowerCase().includes(productSearch.toLowerCase()) ||
          p.sku.toLowerCase().includes(productSearch.toLowerCase())
      )
    : products;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const body: Record<string, unknown> = {
      name,
      description,
      season,
      productIds: selectedProductIds,
    };

    if (startsAt) body.startsAt = new Date(startsAt).toISOString();
    else if (isEdit) body.startsAt = null;
    if (endsAt) body.endsAt = new Date(endsAt).toISOString();
    else if (isEdit) body.endsAt = null;
    if (budget) body.budget = parseFloat(budget);
    else if (isEdit) body.budget = null;
    if (notes) body.notes = notes;

    try {
      const url = isEdit ? `/api/campaigns/${campaign!.id}` : "/api/campaigns";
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
      setError("Error de conexion");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar campana" : "Nueva campana"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Modifica los campos de la campana"
              : "Crea una nueva campana de marketing"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Nombre */}
          <div>
            <Label htmlFor="campaign-name">Nombre *</Label>
            <Input
              id="campaign-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Venta de Halloween 2026"
              required
              className="mt-1"
            />
          </div>

          {/* Descripcion */}
          <div>
            <Label htmlFor="campaign-desc">Descripcion</Label>
            <Input
              id="campaign-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descripcion opcional"
              className="mt-1"
            />
          </div>

          {/* Temporada */}
          <div>
            <Label>Temporada</Label>
            <Select value={season} onValueChange={setSeason}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SEASON_CONFIG).map(([key, cfg]) => (
                  <SelectItem key={key} value={key}>
                    {cfg.emoji} {cfg.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Fechas */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="campaign-starts">Fecha inicio</Label>
              <Input
                id="campaign-starts"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="campaign-ends">Fecha fin</Label>
              <Input
                id="campaign-ends"
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          {/* Presupuesto */}
          <div>
            <Label htmlFor="campaign-budget">Presupuesto (MXN, opcional)</Label>
            <Input
              id="campaign-budget"
              type="number"
              min="0"
              step="1"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="Sin limite"
              className="mt-1"
            />
          </div>

          {/* Productos */}
          <div>
            <Label>Productos ({selectedProductIds.length} seleccionados)</Label>
            <Input
              placeholder="Buscar productos..."
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              className="mt-1 mb-1"
            />
            <div className="border border-dm-border rounded-lg max-h-40 overflow-y-auto">
              {loadingProducts ? (
                <div className="p-3 text-sm text-dm-text-muted">Cargando productos...</div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-3 text-sm text-dm-text-muted">No hay productos</div>
              ) : (
                filteredProducts.map((p) => (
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
                    <span className="text-xs text-dm-text-muted ml-auto">{p.sku}</span>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Notas */}
          <div>
            <Label htmlFor="campaign-notes">Notas</Label>
            <textarea
              id="campaign-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas internas sobre la campana..."
              rows={3}
              className="mt-1 w-full rounded-md border border-dm-border bg-transparent px-3 py-2 text-sm text-dm-text placeholder:text-dm-text-muted focus:outline-none focus:ring-2 focus:ring-dm-gold/40"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving || !name}
              className="bg-dm-gold text-white hover:bg-dm-gold/90"
            >
              {saving ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear campana"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
