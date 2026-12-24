"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import { Plus, Users, ExternalLink, History, Package, Trash2, Search, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { formatDate, LISTING_STATUS_LABELS, LISTING_STATUS_COLORS } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface Group {
  id: string;
  name: string;
  fbUrl: string;
  city: string;
  categories: string;
  rules: string;
  active: boolean;
  createdAt: string;
  _count?: { listings: number };
}

interface ListingGroupEntry {
  id: string;
  sharedAt: string | null;
  status: string;
  listing: {
    id: string;
    status: string;
    draft?: { title: string } | null;
    product: {
      title: string;
      images: { url: string; isCover: boolean }[];
    };
  };
}

interface GroupDetail extends Group {
  listings: ListingGroupEntry[];
}

export default function GroupsPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    fbUrl: "",
    city: "",
    categories: "",
    rules: "",
  });

  const [search, setSearch] = useState("");
  const [filterActive, setFilterActive] = useState<"all" | "active" | "inactive">("all");

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyGroup, setHistoryGroup] = useState<GroupDetail | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [editForm, setEditForm] = useState({ name: "", fbUrl: "", city: "", categories: "", rules: "" });
  const [editSaving, setEditSaving] = useState(false);

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/groups");
      if (!res.ok) throw new Error("Error al cargar grupos");
      const data = await res.json();
      setGroups(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      if (!res.ok) throw new Error("Error al crear grupo");
      toast({ title: "Grupo creado" });
      setOpen(false);
      setForm({ name: "", fbUrl: "", city: "", categories: "", rules: "" });
      fetchGroups();
    } catch {
      toast({ title: "Error", description: "No se pudo crear el grupo", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (group: Group) => {
    try {
      const res = await fetch(`/api/groups/${group.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !group.active }),
      });
      if (!res.ok) throw new Error();
      setGroups((prev) => prev.map((g) => g.id === group.id ? { ...g, active: !g.active } : g));
    } catch {
      toast({ title: "Error", description: "No se pudo actualizar el grupo", variant: "destructive" });
    }
  };

  const handleDeleteGroup = async (group: Group) => {
    if (!confirm(`¿Eliminar el grupo "${group.name}"?`)) return;
    try {
      const res = await fetch(`/api/groups/${group.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setGroups((prev) => prev.filter((g) => g.id !== group.id));
      toast({ title: "Grupo eliminado" });
    } catch {
      toast({ title: "Error", description: "No se pudo eliminar el grupo", variant: "destructive" });
    }
  };

  const handleOpenEdit = (group: Group) => {
    setEditingGroup(group);
    setEditForm({ name: group.name, fbUrl: group.fbUrl, city: group.city || "", categories: group.categories || "", rules: group.rules || "" });
    setEditOpen(true);
  };

  const handleUpdateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    setEditSaving(true);
    try {
      const res = await fetch(`/api/groups/${editingGroup.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      if (!res.ok) throw new Error();
      setGroups((prev) =>
        prev.map((g) => g.id === editingGroup.id ? { ...g, ...editForm } : g)
      );
      toast({ title: "Grupo actualizado" });
      setEditOpen(false);
    } catch {
      toast({ title: "Error", description: "No se pudo actualizar el grupo", variant: "destructive" });
    } finally {
      setEditSaving(false);
    }
  };

  const handleViewHistory = async (group: Group) => {
    setHistoryLoading(true);
    setHistoryOpen(true);
    setHistoryGroup(null);
    try {
      const res = await fetch(`/api/groups/${group.id}`);
      if (!res.ok) throw new Error();
      const data: GroupDetail = await res.json();
      setHistoryGroup(data);
    } catch {
      toast({ title: "Error", description: "No se pudo cargar el historial", variant: "destructive" });
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Grupos"
        subtitle="Gestiona los grupos de Facebook donde publicas"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="bg-dm-gold hover:bg-dm-gold-dark text-white border-0 shadow-dm-sm">
                <Plus className="h-4 w-4 mr-1.5" />
                Agregar grupo
              </Button>
            </DialogTrigger>
            <DialogContent>
              <form onSubmit={handleSubmit}>
                <DialogHeader>
                  <DialogTitle>Nuevo grupo de Facebook</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-dm-text-muted text-xs uppercase tracking-wide">Nombre del grupo *</Label>
                    <Input
                      id="name"
                      placeholder="Compra Venta CDMX"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="input-base"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fbUrl" className="text-dm-text-muted text-xs uppercase tracking-wide">URL del grupo *</Label>
                    <Input
                      id="fbUrl"
                      placeholder="https://www.facebook.com/groups/..."
                      value={form.fbUrl}
                      onChange={(e) => setForm({ ...form, fbUrl: e.target.value })}
                      className="input-base"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="city" className="text-dm-text-muted text-xs uppercase tracking-wide">Ciudad</Label>
                    <Input
                      id="city"
                      placeholder="CDMX, Guadalajara..."
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="input-base"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="categories" className="text-dm-text-muted text-xs uppercase tracking-wide">Categorías</Label>
                    <Input
                      id="categories"
                      placeholder="Disfraces, Halloween, Ropa..."
                      value={form.categories}
                      onChange={(e) => setForm({ ...form, categories: e.target.value })}
                      className="input-base"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="rules" className="text-dm-text-muted text-xs uppercase tracking-wide">Reglas del grupo</Label>
                    <Textarea
                      id="rules"
                      placeholder="Notas sobre las reglas o restricciones del grupo..."
                      value={form.rules}
                      onChange={(e) => setForm({ ...form, rules: e.target.value })}
                      className="input-base resize-none"
                      rows={3}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" className="border-dm-border text-dm-text-muted" onClick={() => setOpen(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={saving} className="bg-dm-gold hover:bg-dm-gold-dark text-white border-0">
                    {saving ? "Guardando..." : "Agregar grupo"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      {!loading && groups.length > 0 && (
        <div className="flex gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted pointer-events-none" />
            <Input
              placeholder="Buscar grupo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-base pl-8 h-9 text-sm"
            />
          </div>
          <select
            value={filterActive}
            onChange={(e) => setFilterActive(e.target.value as typeof filterActive)}
            className="h-9 px-2 text-sm border border-dm-border rounded-lg bg-dm-surface text-dm-text focus:outline-none focus:ring-2 focus:ring-dm-gold/30"
          >
            <option value="all">Todos</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>
        </div>
      )}

      {(() => {
        const filtered = groups.filter((g) => {
          const matchSearch =
            !search ||
            g.name.toLowerCase().includes(search.toLowerCase()) ||
            (g.city && g.city.toLowerCase().includes(search.toLowerCase())) ||
            (g.categories && g.categories.toLowerCase().includes(search.toLowerCase()));
          const matchActive =
            filterActive === "all" ||
            (filterActive === "active" && g.active) ||
            (filterActive === "inactive" && !g.active);
          return matchSearch && matchActive;
        });

        return loading ? (
        <div className="text-center text-dm-text-muted py-8 text-sm">Cargando...</div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No hay grupos registrados"
          description="Agrega los grupos de Facebook donde vendes."
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title="Sin resultados" description="Ajusta los filtros de búsqueda." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((group) => (
            <Card key={group.id} className={`card-base shadow-none ${!group.active ? "opacity-60" : ""}`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-medium text-dm-text">{group.name}</h3>
                    {group.city && (
                      <p className="text-xs text-dm-text-muted">{group.city}</p>
                    )}
                  </div>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-md font-medium border ${
                      group.active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-gray-100 text-gray-500 border-gray-200"
                    }`}
                  >
                    {group.active ? "Activo" : "Inactivo"}
                  </span>
                </div>

                {group.categories && (
                  <p className="text-xs text-dm-text-muted mb-2">
                    Categorías: {group.categories}
                  </p>
                )}

                {group.rules && (
                  <p className="text-xs text-dm-text-muted mb-3 line-clamp-2">
                    {group.rules}
                  </p>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-dm-border">
                  <span className="text-xs text-dm-text-muted">
                    {group._count?.listings || 0} publicaciones
                  </span>
                  <div className="flex gap-1.5 items-center">
                    <button
                      onClick={() => handleOpenEdit(group)}
                      className="text-dm-text-muted hover:text-dm-gold transition-colors p-1"
                      title="Editar grupo"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7 px-2 border-dm-border text-dm-text-muted hover:text-dm-text"
                      onClick={() => handleViewHistory(group)}
                    >
                      <History className="h-3 w-3 mr-1" />
                      Historial
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className={`text-xs h-7 px-2 border-dm-border ${group.active ? "text-green-600 hover:text-green-700" : "text-dm-text-muted hover:text-dm-text"}`}
                      onClick={() => handleToggleActive(group)}
                      title={group.active ? "Pausar grupo" : "Activar grupo"}
                    >
                      {group.active ? "Activo" : "Inactivo"}
                    </Button>
                    <button
                      onClick={() => handleDeleteGroup(group)}
                      className="text-dm-text-muted hover:text-red-500 transition-colors p-1"
                      title="Eliminar grupo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <a
                      href={group.fbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-dm-gold hover:text-dm-gold-dark p-1"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      );
      })()}

      {/* Dialog de edición */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <form onSubmit={handleUpdateGroup}>
            <DialogHeader>
              <DialogTitle>Editar grupo</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Nombre del grupo *</Label>
                <Input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="input-base"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">URL del grupo *</Label>
                <Input
                  value={editForm.fbUrl}
                  onChange={(e) => setEditForm({ ...editForm, fbUrl: e.target.value })}
                  className="input-base"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Ciudad</Label>
                <Input
                  value={editForm.city}
                  onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                  className="input-base"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Categorías</Label>
                <Input
                  value={editForm.categories}
                  onChange={(e) => setEditForm({ ...editForm, categories: e.target.value })}
                  className="input-base"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-dm-text-muted text-xs uppercase tracking-wide">Reglas del grupo</Label>
                <Textarea
                  value={editForm.rules}
                  onChange={(e) => setEditForm({ ...editForm, rules: e.target.value })}
                  className="input-base resize-none"
                  rows={3}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" className="border-dm-border text-dm-text-muted" onClick={() => setEditOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={editSaving} className="bg-dm-gold hover:bg-dm-gold-dark text-white border-0">
                {editSaving ? "Guardando..." : "Guardar cambios"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog de historial */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Historial de publicaciones
              {historyGroup && ` — ${historyGroup.name}`}
            </DialogTitle>
          </DialogHeader>
          {historyLoading ? (
            <div className="text-center text-dm-text-muted py-8 text-sm">Cargando...</div>
          ) : historyGroup && historyGroup.listings.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No hay publicaciones en este grupo"
            />
          ) : (
            <div className="space-y-3">
              {historyGroup?.listings.map((entry) => {
                const coverImg = entry.listing.product.images.find((i) => i.isCover);
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 p-3 border border-dm-border rounded-lg"
                  >
                    <div className="w-10 h-10 bg-dm-bg rounded-lg overflow-hidden shrink-0 border border-dm-border">
                      {coverImg ? (
                        <Image
                          src={coverImg.url}
                          alt={entry.listing.product.title}
                          width={40}
                          height={40}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Package className="h-4 w-4 text-dm-border-strong" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-dm-text truncate">
                        {entry.listing.product.title}
                      </p>
                      {entry.listing.draft?.title && (
                        <p className="text-xs text-dm-text-muted truncate">
                          {entry.listing.draft.title}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          LISTING_STATUS_COLORS[entry.listing.status] || "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {LISTING_STATUS_LABELS[entry.listing.status] || entry.listing.status}
                      </span>
                      <span className="text-xs text-dm-text-muted">
                        {entry.sharedAt ? formatDate(entry.sharedAt) : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
