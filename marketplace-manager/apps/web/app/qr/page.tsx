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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  Share2,
  QrCode,
  Pencil,
  Trash2,
  Search,
  Download,
  MousePointerClick,
  TrendingUp,
  Link2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import QRCodeLib from "qrcode";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface ShortLink {
  id: string;
  slug: string;
  destination: string;
  title: string;
  type: string;
  campaign: string;
  active: boolean;
  expiresAt: string | null;
  clicks: number;
  createdAt: string;
  updatedAt: string;
}

interface DashboardStats {
  totalClicks: number;
  avgClicksPerDay: number;
  notFoundClicks: number;
  activeLinks: number;
  clicksByDay: { date: string; count: number }[];
  topLinks: { id: string; slug: string; title: string; clicks: number }[];
  campaigns: { campaign: string; linkCount: number; clicks: number }[];
}

const LINK_TYPES = [
  { value: "promocion", label: "Promocion" },
  { value: "evento", label: "Evento" },
  { value: "producto", label: "Producto" },
  { value: "redes", label: "Redes" },
  { value: "tienda", label: "Tienda" },
  { value: "otro", label: "Otro" },
] as const;

const SHORT_DOMAIN = "manager.disfracesmary.com";

// ── Componente principal ─────────────────────────────────────────────────────

export default function QRPage() {
  const [tab, setTab] = useState("stats");

  return (
    <div className="px-4 md:px-6 pb-6 max-w-7xl mx-auto">
      <PageHeader
        title="Códigos QR"
        subtitle="Gestiona enlaces cortos y genera códigos QR para campañas"
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="stats">Estadísticas</TabsTrigger>
          <TabsTrigger value="links">Links</TabsTrigger>
        </TabsList>

        <TabsContent value="stats">
          <StatsTab />
        </TabsContent>

        <TabsContent value="links">
          <LinksTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── Tab de estadísticas ──────────────────────────────────────────────────────

function StatsTab() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/links/stats")
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="p-4 animate-pulse">
            <div className="h-4 w-20 bg-dm-surface-2 rounded mb-2" />
            <div className="h-8 w-16 bg-dm-surface-2 rounded" />
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) {
    return <p className="text-dm-text-muted text-sm">Error al cargar estadísticas.</p>;
  }

  const totalCampaignClicks = stats.campaigns.reduce((s, c) => s + c.clicks, 0) || 1;
  const totalTopClicks = stats.topLinks.reduce((s, l) => s + l.clicks, 0) || 1;

  return (
    <div className="space-y-6">
      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Clicks totales"
          value={stats.totalClicks}
          icon={<MousePointerClick className="h-4 w-4" />}
        />
        <StatCard
          label="Promedio / día"
          value={stats.avgClicksPerDay}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="404 clicks"
          value={stats.notFoundClicks}
          icon={<Search className="h-4 w-4" />}
        />
        <StatCard
          label="Links activos"
          value={stats.activeLinks}
          icon={<Link2 className="h-4 w-4" />}
        />
      </div>

      {/* Clicks por día — tabla compacta */}
      {stats.clicksByDay.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-dm-text mb-3">Clicks por día (últimos 30 días)</h3>
          <ClicksChart data={stats.clicksByDay} />
        </Card>
      )}

      {/* Campañas */}
      {stats.campaigns.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-dm-text mb-3">Campañas</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaña</TableHead>
                <TableHead className="text-right">Links</TableHead>
                <TableHead className="text-right">Clicks</TableHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.campaigns.map((c) => (
                <TableRow key={c.campaign}>
                  <TableCell className="font-medium">{c.campaign}</TableCell>
                  <TableCell className="text-right">{c.linkCount}</TableCell>
                  <TableCell className="text-right">{c.clicks}</TableCell>
                  <TableCell className="text-right">
                    {Math.round((c.clicks / totalCampaignClicks) * 100)}%
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Top links */}
      {stats.topLinks.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-dm-text mb-3">Top links</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>URL corta</TableHead>
                <TableHead>Título</TableHead>
                <TableHead className="text-right">Clicks</TableHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.topLinks.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-mono text-xs text-dm-gold">
                    /r/{l.slug}
                  </TableCell>
                  <TableCell>{l.title || l.slug}</TableCell>
                  <TableCell className="text-right">{l.clicks}</TableCell>
                  <TableCell className="text-right">
                    {Math.round((l.clicks / totalTopClicks) * 100)}%
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

// ── Gráfica simple de barras SVG ─────────────────────────────────────────────

function ClicksChart({ data }: { data: { date: string; count: number }[] }) {
  const max = Math.max(...data.map((d) => d.count), 1);
  const barWidth = Math.max(4, Math.min(20, Math.floor(600 / data.length) - 2));
  const chartWidth = data.length * (barWidth + 2);
  const chartHeight = 120;

  return (
    <div className="overflow-x-auto">
      <svg
        width={Math.max(chartWidth, 300)}
        height={chartHeight + 24}
        className="text-dm-text-muted"
      >
        {data.map((d, i) => {
          const h = (d.count / max) * chartHeight;
          const x = i * (barWidth + 2);
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={chartHeight - h}
                width={barWidth}
                height={Math.max(h, 1)}
                className="fill-dm-gold"
                rx={1}
              />
              {/* Show label every few bars */}
              {(i % Math.ceil(data.length / 8) === 0 || i === data.length - 1) && (
                <text
                  x={x + barWidth / 2}
                  y={chartHeight + 14}
                  textAnchor="middle"
                  className="fill-current text-[8px]"
                >
                  {d.date.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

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

// ── Tab de links ─────────────────────────────────────────────────────────────

function LinksTab() {
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [loading, setLoading] = useState(true);

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [editLink, setEditLink] = useState<ShortLink | null>(null);
  const [qrLink, setQrLink] = useState<ShortLink | null>(null);
  const [deleteLink, setDeleteLink] = useState<ShortLink | null>(null);

  const fetchLinks = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (search) params.set("search", search);
    if (typeFilter) params.set("type", typeFilter);

    fetch(`/api/links?${params}`)
      .then((r) => r.json())
      .then((data) => {
        setLinks(data.links ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.totalPages ?? 1);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search, typeFilter]);

  useEffect(() => {
    fetchLinks();
  }, [fetchLinks]);

  const handleCopy = (slug: string) => {
    navigator.clipboard.writeText(`https://${SHORT_DOMAIN}/r/${slug}`);
  };

  const handleShare = (link: ShortLink) => {
    const url = `https://${SHORT_DOMAIN}/r/${link.slug}`;
    if (navigator.share) {
      navigator.share({ title: link.title || link.slug, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url);
    }
  };

  const handleDelete = async () => {
    if (!deleteLink) return;
    await fetch(`/api/links/${deleteLink.id}`, { method: "DELETE" });
    setDeleteLink(null);
    fetchLinks();
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="flex gap-2 flex-1 w-full sm:w-auto">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
            <Input
              placeholder="Buscar links..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={typeFilter}
            onValueChange={(v) => {
              setTypeFilter(v === "all" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {LINK_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          className="bg-dm-gold text-white hover:bg-dm-gold/90"
          onClick={() => setCreateOpen(true)}
        >
          <Plus className="h-4 w-4 mr-1" />
          Nuevo link
        </Button>
      </div>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>URL corta</TableHead>
              <TableHead className="hidden md:table-cell">Destino</TableHead>
              <TableHead className="hidden lg:table-cell">Campaña</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Clicks</TableHead>
              <TableHead className="hidden md:table-cell">Actualizado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={7}>
                    <div className="h-5 bg-dm-surface-2 rounded animate-pulse" />
                  </TableCell>
                </TableRow>
              ))
            ) : links.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-dm-text-muted py-8">
                  {search || typeFilter
                    ? "No se encontraron enlaces con esos filtros"
                    : "No hay enlaces creados aún"}
                </TableCell>
              </TableRow>
            ) : (
              links.map((link) => (
                <TableRow key={link.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-mono text-xs text-dm-gold truncate max-w-[200px]">
                        /r/{link.slug}
                      </span>
                      {link.title && (
                        <span className="text-xs text-dm-text-muted truncate max-w-[200px]">
                          {link.title}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <a
                      href={link.destination}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-dm-text-muted hover:text-dm-gold truncate max-w-[250px] inline-flex items-center gap-1"
                    >
                      {link.destination.replace(/^https?:\/\//, "").slice(0, 40)}
                      <ExternalLink className="h-3 w-3 flex-shrink-0" />
                    </a>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <span className="text-xs text-dm-text-muted">
                      {link.campaign || "—"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs capitalize px-2 py-0.5 rounded-full bg-dm-surface-2 text-dm-text-muted">
                      {link.type}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-medium">{link.clicks}</TableCell>
                  <TableCell className="hidden md:table-cell text-xs text-dm-text-muted">
                    {new Date(link.updatedAt).toLocaleDateString("es-MX")}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleCopy(link.slug)}
                        title="Copiar URL"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => handleShare(link)}
                        title="Compartir"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setQrLink(link)}
                        title="Código QR"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setEditLink(link)}
                        title="Editar"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-500 hover:text-red-600"
                        onClick={() => setDeleteLink(link)}
                        title="Eliminar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-dm-text-muted">
          <span>
            {total} enlace{total !== 1 ? "s" : ""} en total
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
      <LinkFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={fetchLinks}
      />

      {/* Edit dialog */}
      {editLink && (
        <LinkFormDialog
          open={!!editLink}
          onClose={() => setEditLink(null)}
          onSaved={fetchLinks}
          link={editLink}
        />
      )}

      {/* QR dialog */}
      {qrLink && (
        <QRModal
          open={!!qrLink}
          onClose={() => setQrLink(null)}
          link={qrLink}
        />
      )}

      {/* Delete confirmation */}
      <Dialog open={!!deleteLink} onOpenChange={() => setDeleteLink(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar enlace</DialogTitle>
            <DialogDescription>
              Se eliminará permanentemente el enlace{" "}
              <strong>/r/{deleteLink?.slug}</strong> y todo su historial de clicks.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteLink(null)}>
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

// ── Formulario de crear/editar enlace ────────────────────────────────────────

function LinkFormDialog({
  open,
  onClose,
  onSaved,
  link,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  link?: ShortLink;
}) {
  const isEdit = !!link;

  const [slug, setSlug] = useState(link?.slug ?? "");
  const [destination, setDestination] = useState(link?.destination ?? "");
  const [title, setTitle] = useState(link?.title ?? "");
  const [type, setType] = useState(link?.type ?? "otro");
  const [campaign, setCampaign] = useState(link?.campaign ?? "");
  const [utmSource, setUtmSource] = useState("");
  const [utmMedium, setUtmMedium] = useState("");
  const [utmContent, setUtmContent] = useState("");
  const [utmTerm, setUtmTerm] = useState("");
  const [expiresAt, setExpiresAt] = useState(
    link?.expiresAt ? link.expiresAt.slice(0, 16) : ""
  );
  const [active, setActive] = useState(link?.active ?? true);
  const [showUtm, setShowUtm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const body: Record<string, unknown> = {
      destination,
      title,
      type,
      campaign,
      utmSource,
      utmMedium,
      utmContent,
      utmTerm,
      active,
    };
    if (slug) body.slug = slug;
    if (expiresAt) body.expiresAt = new Date(expiresAt).toISOString();
    else if (isEdit) body.expiresAt = null;

    try {
      const url = isEdit ? `/api/links/${link!.id}` : "/api/links";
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
          <DialogTitle>{isEdit ? "Editar enlace" : "Nuevo enlace"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Modifica los campos del enlace"
              : "Crea un nuevo enlace corto para compartir"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Domain + slug */}
          <div>
            <Label htmlFor="slug">URL corta</Label>
            <div className="flex items-center gap-1 mt-1">
              <span className="text-xs text-dm-text-muted whitespace-nowrap">
                {SHORT_DOMAIN}/r/
              </span>
              <Input
                id="slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                placeholder="auto-generado"
                className="flex-1"
              />
            </div>
          </div>

          {/* Destination */}
          <div>
            <Label htmlFor="destination">URL de destino *</Label>
            <Input
              id="destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="https://ejemplo.com/pagina"
              required
              className="mt-1"
            />
          </div>

          {/* Title */}
          <div>
            <Label htmlFor="title">Título</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nombre descriptivo"
              className="mt-1"
            />
          </div>

          {/* Type */}
          <div>
            <Label>Tipo</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LINK_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Campaign */}
          <div>
            <Label htmlFor="campaign">Campaña</Label>
            <Input
              id="campaign"
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="navidad-2026"
              className="mt-1"
            />
          </div>

          {/* Active toggle (only on edit) */}
          {isEdit && (
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="active"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="rounded border-dm-border"
              />
              <Label htmlFor="active" className="mb-0">
                Enlace activo
              </Label>
            </div>
          )}

          {/* Expiration */}
          <div>
            <Label htmlFor="expiresAt">Expiración (opcional)</Label>
            <Input
              id="expiresAt"
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="mt-1"
            />
          </div>

          {/* UTM fields — collapsible */}
          <div>
            <button
              type="button"
              className="flex items-center gap-1 text-xs text-dm-text-muted hover:text-dm-text"
              onClick={() => setShowUtm(!showUtm)}
            >
              {showUtm ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              Parámetros UTM
            </button>
            {showUtm && (
              <div className="grid grid-cols-2 gap-3 mt-2">
                <div>
                  <Label htmlFor="utmSource" className="text-xs">utm_source</Label>
                  <Input
                    id="utmSource"
                    value={utmSource}
                    onChange={(e) => setUtmSource(e.target.value)}
                    className="mt-0.5"
                    placeholder="facebook"
                  />
                </div>
                <div>
                  <Label htmlFor="utmMedium" className="text-xs">utm_medium</Label>
                  <Input
                    id="utmMedium"
                    value={utmMedium}
                    onChange={(e) => setUtmMedium(e.target.value)}
                    className="mt-0.5"
                    placeholder="social"
                  />
                </div>
                <div>
                  <Label htmlFor="utmContent" className="text-xs">utm_content</Label>
                  <Input
                    id="utmContent"
                    value={utmContent}
                    onChange={(e) => setUtmContent(e.target.value)}
                    className="mt-0.5"
                    placeholder="banner"
                  />
                </div>
                <div>
                  <Label htmlFor="utmTerm" className="text-xs">utm_term</Label>
                  <Input
                    id="utmTerm"
                    value={utmTerm}
                    onChange={(e) => setUtmTerm(e.target.value)}
                    className="mt-0.5"
                    placeholder="disfraz"
                  />
                </div>
              </div>
            )}
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving || !destination}
              className="bg-dm-gold text-white hover:bg-dm-gold/90"
            >
              {saving ? "Guardando..." : isEdit ? "Guardar cambios" : "Crear enlace"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Modal de QR ──────────────────────────────────────────────────────────────

function QRModal({
  open,
  onClose,
  link,
}: {
  open: boolean;
  onClose: () => void;
  link: ShortLink;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const shortUrl = `https://${SHORT_DOMAIN}/r/${link.slug}`;

  useEffect(() => {
    if (!open) return;
    setQrDataUrl(null);
    QRCodeLib.toDataURL(
      shortUrl,
      { width: 400, margin: 2, color: { dark: "#1a1a1a", light: "#ffffff" } },
    ).then((url) => setQrDataUrl(url)).catch(console.error);
  }, [shortUrl, open]);

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement("a");
    a.download = `qr-${link.slug}.png`;
    a.href = qrDataUrl;
    a.click();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Código QR</DialogTitle>
          <DialogDescription>
            {link.title || link.slug}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrDataUrl} alt={`QR ${link.slug}`} className="rounded-lg" width={280} height={280} />
          ) : (
            <div className="w-[280px] h-[280px] flex items-center justify-center">
              <div className="animate-spin h-6 w-6 border-2 border-dm-gold border-t-transparent rounded-full" />
            </div>
          )}
          <p className="text-xs text-dm-text-muted text-center break-all">{shortUrl}</p>
          <Button onClick={handleDownload} disabled={!qrDataUrl} className="w-full bg-dm-gold text-white hover:bg-dm-gold/90">
            <Download className="h-4 w-4 mr-1" />
            Descargar PNG
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
