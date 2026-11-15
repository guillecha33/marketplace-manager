"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import { Plus, Users, ExternalLink, History, Package } from "lucide-react";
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

  // Historial
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyGroup, setHistoryGroup] = useState<GroupDetail | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/groups");
      const data = await res.json();
      setGroups(data);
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
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Grupos</h1>
          <p className="text-gray-500 text-sm mt-1">
            Gestiona los grupos de Facebook donde publicas
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4 mr-2" />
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
                  <Label htmlFor="name">Nombre del grupo *</Label>
                  <Input
                    id="name"
                    placeholder="Compra Venta CDMX"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fbUrl">URL del grupo *</Label>
                  <Input
                    id="fbUrl"
                    placeholder="https://www.facebook.com/groups/..."
                    value={form.fbUrl}
                    onChange={(e) => setForm({ ...form, fbUrl: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="city">Ciudad</Label>
                  <Input
                    id="city"
                    placeholder="CDMX, Guadalajara..."
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="categories">Categorías</Label>
                  <Input
                    id="categories"
                    placeholder="Disfraces, Halloween, Ropa..."
                    value={form.categories}
                    onChange={(e) => setForm({ ...form, categories: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rules">Reglas del grupo</Label>
                  <Textarea
                    id="rules"
                    placeholder="Notas sobre las reglas o restricciones del grupo..."
                    value={form.rules}
                    onChange={(e) => setForm({ ...form, rules: e.target.value })}
                    rows={3}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Guardando..." : "Agregar grupo"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <div className="text-center text-gray-400 py-8">Cargando...</div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-gray-400 border-2 border-dashed rounded-lg">
          <Users className="h-12 w-12 mb-3 opacity-30" />
          <p>No hay grupos registrados</p>
          <p className="text-sm mt-1">Agrega los grupos de Facebook donde vendes</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((group) => (
            <Card key={group.id} className={!group.active ? "opacity-60" : ""}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <h3 className="font-medium text-gray-900">{group.name}</h3>
                    {group.city && (
                      <p className="text-xs text-gray-400">{group.city}</p>
                    )}
                  </div>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      group.active
                        ? "bg-green-100 text-green-700"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {group.active ? "Activo" : "Inactivo"}
                  </span>
                </div>

                {group.categories && (
                  <p className="text-xs text-gray-500 mb-2">
                    Categorías: {group.categories}
                  </p>
                )}

                {group.rules && (
                  <p className="text-xs text-gray-400 mb-3 line-clamp-2">
                    {group.rules}
                  </p>
                )}

                <div className="flex items-center justify-between pt-2 border-t">
                  <span className="text-xs text-gray-400">
                    {group._count?.listings || 0} publicaciones
                  </span>
                  <div className="flex gap-2 items-center">
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7 px-2"
                      onClick={() => handleViewHistory(group)}
                    >
                      <History className="h-3 w-3 mr-1" />
                      Historial
                    </Button>
                    <span className="text-xs text-gray-400">
                      {formatDate(group.createdAt)}
                    </span>
                    <a
                      href={group.fbUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-500 hover:text-blue-700"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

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
            <div className="text-center text-gray-400 py-8">Cargando...</div>
          ) : historyGroup && historyGroup.listings.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-gray-400">
              <Package className="h-8 w-8 mb-2 opacity-30" />
              <p className="text-sm">No hay publicaciones en este grupo</p>
            </div>
          ) : (
            <div className="space-y-3">
              {historyGroup?.listings.map((entry) => {
                const coverImg = entry.listing.product.images.find((i) => i.isCover);
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 p-3 border rounded-lg"
                  >
                    <div className="w-10 h-10 bg-gray-100 rounded overflow-hidden shrink-0">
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
                          <Package className="h-4 w-4 text-gray-300" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {entry.listing.product.title}
                      </p>
                      {entry.listing.draft?.title && (
                        <p className="text-xs text-gray-500 truncate">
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
                      <span className="text-xs text-gray-400">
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
