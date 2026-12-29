"use client";

import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface Supplier {
  id: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  notes: string;
  active: boolean;
  _count: { purchaseOrders: number };
}

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", contact: "", phone: "", email: "", notes: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/suppliers")
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setSuppliers(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const resetForm = () => {
    setForm({ name: "", contact: "", phone: "", email: "", notes: "" });
    setEditingId(null);
    setShowForm(false);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const isEdit = !!editingId;
      const res = await fetch(isEdit ? `/api/suppliers/${editingId}` : "/api/suppliers", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error();
      const supplier = await res.json();
      if (isEdit) {
        setSuppliers((prev) => prev.map((s) => s.id === editingId ? { ...s, ...supplier } : s));
      } else {
        setSuppliers((prev) => [{ ...supplier, _count: { purchaseOrders: 0 } }, ...prev]);
      }
      resetForm();
      toast({ title: isEdit ? "Proveedor actualizado" : "Proveedor creado" });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("¿Eliminar este proveedor?")) return;
    try {
      const res = await fetch(`/api/suppliers/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
      toast({ title: "Proveedor eliminado" });
    } catch {
      toast({ title: "Error — puede tener órdenes vinculadas", variant: "destructive" });
    }
  };

  const handleEdit = (s: Supplier) => {
    setForm({ name: s.name, contact: s.contact, phone: s.phone, email: s.email, notes: s.notes });
    setEditingId(s.id);
    setShowForm(true);
  };

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader
        title="Proveedores"
        subtitle={`${suppliers.length} proveedor${suppliers.length !== 1 ? "es" : ""}`}
      />

      <div className="mb-4">
        <Button onClick={() => { resetForm(); setShowForm(!showForm); }} variant="outline" size="sm">
          <Plus className="h-4 w-4 mr-1" />
          {showForm ? "Cancelar" : "Nuevo proveedor"}
        </Button>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardContent className="pt-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Nombre *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nombre del proveedor" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Contacto</Label>
                <Input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Persona de contacto" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Teléfono</Label>
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="55 1234 5678" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="correo@proveedor.com" />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Notas</Label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notas adicionales" />
            </div>
            <Button onClick={handleSave} disabled={saving || !form.name.trim()} size="sm">
              {saving ? "Guardando..." : editingId ? "Actualizar" : "Crear proveedor"}
            </Button>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <p className="text-center text-sm text-gray-400 py-8">Cargando...</p>
      ) : suppliers.length === 0 ? (
        <EmptyState icon={Building2} title="Sin proveedores" description="Registra tu primer proveedor." />
      ) : (
        <div className="space-y-2">
          {suppliers.map((s) => (
            <Card key={s.id} className="card-base shadow-none">
              <CardContent className="p-3 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
                  <Building2 className="h-5 w-5 text-blue-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{s.name}</p>
                  <p className="text-xs text-gray-500">
                    {[s.contact, s.phone, s.email].filter(Boolean).join(" · ") || "Sin datos de contacto"}
                    {" · "}{s._count.purchaseOrders} orden{s._count.purchaseOrders !== 1 ? "es" : ""}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button size="sm" variant="ghost" onClick={() => handleEdit(s)}><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => handleDelete(s.id)}><Trash2 className="h-3.5 w-3.5 text-red-500" /></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
