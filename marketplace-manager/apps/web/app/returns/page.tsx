"use client";

import { useEffect, useState } from "react";
import { Plus, RotateCcw, CheckCircle2, XCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { formatPrice, formatDate } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface ReturnItem {
  id: string;
  type: string;
  status: string;
  reason: string;
  description: string;
  amount: number;
  productId: string | null;
  stockReturned: boolean;
  createdAt: string;
  order: { orderNumber: string } | null;
  createdBy: { name: string } | null;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  pending: { label: "Pendiente", color: "bg-amber-100 text-amber-700", icon: Clock },
  approved: { label: "Aprobada", color: "bg-blue-100 text-blue-700", icon: CheckCircle2 },
  completed: { label: "Completada", color: "bg-green-100 text-green-700", icon: CheckCircle2 },
  rejected: { label: "Rechazada", color: "bg-red-100 text-red-700", icon: XCircle },
};

const REASON_LABELS: Record<string, string> = {
  defective: "Defectuoso",
  wrong_size: "Talla incorrecta",
  not_as_described: "No es como se describió",
  changed_mind: "Cambio de opinión",
  damaged: "Dañado",
  other: "Otro",
};

const TYPE_LABELS: Record<string, string> = {
  refund: "Reembolso",
  exchange: "Cambio",
  credit: "Crédito",
  rejected: "Rechazada",
};

export default function ReturnsPage() {
  const [returns, setReturns] = useState<ReturnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [form, setForm] = useState({
    orderId: "",
    type: "refund",
    reason: "other",
    description: "",
    amount: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const params = filterStatus !== "all" ? `?status=${filterStatus}` : "";
    fetch(`/api/returns${params}`)
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setReturns(Array.isArray(data) ? data : []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [filterStatus]);

  const handleCreate = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          orderId: form.orderId || null,
          amount: parseFloat(form.amount) || 0,
        }),
      });
      if (!res.ok) throw new Error();
      const item = await res.json();
      setReturns((prev) => [item, ...prev]);
      setShowForm(false);
      setForm({ orderId: "", type: "refund", reason: "other", description: "", amount: "", notes: "" });
      toast({ title: "Devolución registrada" });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      const res = await fetch(`/api/returns/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error();
      setReturns((prev) => prev.map((r) => r.id === id ? { ...r, status } : r));
      toast({ title: `Estado: ${STATUS_CONFIG[status]?.label || status}` });
    } catch {
      toast({ title: "Error", variant: "destructive" });
    }
  };

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <PageHeader title="Devoluciones" subtitle={`${returns.length} devolución${returns.length !== 1 ? "es" : ""}`} />

      <div className="flex gap-3 mb-4">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-36"><SelectValue placeholder="Estado" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="pending">Pendientes</SelectItem>
            <SelectItem value="approved">Aprobadas</SelectItem>
            <SelectItem value="completed">Completadas</SelectItem>
            <SelectItem value="rejected">Rechazadas</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => setShowForm(!showForm)} variant="outline" size="sm">
          <Plus className="h-4 w-4 mr-1" />
          {showForm ? "Cancelar" : "Nueva devolución"}
        </Button>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardContent className="pt-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Tipo</Label>
                <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="refund">Reembolso</SelectItem>
                    <SelectItem value="exchange">Cambio</SelectItem>
                    <SelectItem value="credit">Crédito</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Razón</Label>
                <Select value={form.reason} onValueChange={(v) => setForm({ ...form, reason: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(REASON_LABELS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Monto</Label>
                <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs"># Orden (opcional)</Label>
                <Input value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })} placeholder="ID de la orden" />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Descripción</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} placeholder="Detalle de la devolución..." />
            </div>
            <Button onClick={handleCreate} disabled={saving} size="sm">
              {saving ? "Registrando..." : "Registrar devolución"}
            </Button>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <p className="text-center text-sm text-gray-400 py-8">Cargando...</p>
      ) : returns.length === 0 ? (
        <EmptyState icon={RotateCcw} title="Sin devoluciones" description="No hay devoluciones registradas." />
      ) : (
        <div className="space-y-2">
          {returns.map((r) => {
            const cfg = STATUS_CONFIG[r.status] || STATUS_CONFIG.pending;
            return (
              <Card key={r.id} className="card-base shadow-none">
                <CardContent className="p-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center shrink-0">
                      <RotateCcw className="h-5 w-5 text-amber-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${cfg.color}`}>{cfg.label}</span>
                        <span className="text-xs text-gray-500">{TYPE_LABELS[r.type] || r.type}</span>
                        {r.order && <span className="text-xs text-gray-400">· {r.order.orderNumber}</span>}
                      </div>
                      <p className="text-sm">{REASON_LABELS[r.reason] || r.reason}{r.description ? `: ${r.description}` : ""}</p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                        {r.amount > 0 && <span className="font-medium text-red-600">{formatPrice(r.amount)}</span>}
                        <span>{formatDate(r.createdAt)}</span>
                        {r.createdBy && <span>por {r.createdBy.name}</span>}
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {r.status === "pending" && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => handleUpdateStatus(r.id, "approved")} title="Aprobar">
                            <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handleUpdateStatus(r.id, "rejected")} title="Rechazar">
                            <XCircle className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </>
                      )}
                      {r.status === "approved" && (
                        <Button size="sm" variant="ghost" onClick={() => handleUpdateStatus(r.id, "completed")} title="Completar">
                          <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
