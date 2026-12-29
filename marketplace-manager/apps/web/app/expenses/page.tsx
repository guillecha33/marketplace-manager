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
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Pencil,
  Wallet,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Download,
  Calendar,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────────────────────

interface Expense {
  id: string;
  description: string;
  amount: number;
  category: string;
  productId: string | null;
  campaignId: string | null;
  reference: string;
  paymentMethod: string;
  date: string;
  notes: string;
  createdAt: string;
}

interface Summary {
  totalAmount: number;
  byCategory: Record<string, number>;
  byPaymentMethod: Record<string, number>;
}

interface DashboardSummary {
  totalExpenses: number;
  expensesByCategory: Record<string, number>;
  expensesByMonth: { month: string; total: number }[];
  topCategories: { category: string; total: number }[];
  avgDailyExpense: number;
  comparisonWithPrevPeriod: number;
}

// ── Config de categorías ─────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<string, { label: string; className: string; color: string }> = {
  inventario:  { label: "Inventario",  className: "bg-blue-100 text-blue-800",   color: "#3b82f6" },
  envio:       { label: "Envío",       className: "bg-purple-100 text-purple-800", color: "#8b5cf6" },
  publicidad:  { label: "Publicidad",  className: "bg-orange-100 text-orange-800", color: "#f97316" },
  renta:       { label: "Renta",       className: "bg-red-100 text-red-800",     color: "#ef4444" },
  servicios:   { label: "Servicios",   className: "bg-cyan-100 text-cyan-800",   color: "#06b6d4" },
  materiales:  { label: "Materiales",  className: "bg-green-100 text-green-800", color: "#22c55e" },
  otro:        { label: "Otro",        className: "bg-gray-100 text-gray-800",   color: "#6b7280" },
};

const PAYMENT_METHOD_CONFIG: Record<string, { label: string; className: string }> = {
  efectivo:      { label: "Efectivo",      className: "bg-green-50 text-green-700" },
  transferencia: { label: "Transferencia", className: "bg-blue-50 text-blue-700" },
  tarjeta:       { label: "Tarjeta",       className: "bg-purple-50 text-purple-700" },
  otro:          { label: "Otro",          className: "bg-gray-50 text-gray-700" },
};

const CATEGORY_OPTIONS = [
  { value: "inventario",  label: "Inventario" },
  { value: "envio",       label: "Envío" },
  { value: "publicidad",  label: "Publicidad" },
  { value: "renta",       label: "Renta" },
  { value: "servicios",   label: "Servicios" },
  { value: "materiales",  label: "Materiales" },
  { value: "otro",        label: "Otro" },
];

const PAYMENT_OPTIONS = [
  { value: "efectivo",      label: "Efectivo" },
  { value: "transferencia", label: "Transferencia" },
  { value: "tarjeta",       label: "Tarjeta" },
  { value: "otro",          label: "Otro" },
];

function formatMoney(n: number): string {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ── Componente principal ─────────────────────────────────────────────────────

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<Summary>({ totalAmount: 0, byCategory: {}, byPaymentMethod: {} });

  // Dashboard summary
  const [dashSummary, setDashSummary] = useState<DashboardSummary | null>(null);
  const [periodDays, setPeriodDays] = useState(30);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deleteExpense, setDeleteExpense] = useState<Expense | null>(null);

  const fetchExpenses = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "20");
    if (search) params.set("search", search);
    if (categoryFilter) params.set("category", categoryFilter);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);

    fetch(`/api/expenses?${params}`)
      .then((r) => r.json())
      .then((data) => {
        setExpenses(data.expenses ?? []);
        setTotal(data.total ?? 0);
        setTotalPages(data.pages ?? 1);
        setSummary(data.summary ?? { totalAmount: 0, byCategory: {}, byPaymentMethod: {} });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [page, search, categoryFilter, dateFrom, dateTo]);

  const fetchDashSummary = useCallback(() => {
    fetch(`/api/expenses/summary?days=${periodDays}`)
      .then((r) => r.json())
      .then((data) => setDashSummary(data))
      .catch(() => {});
  }, [periodDays]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  useEffect(() => {
    fetchDashSummary();
  }, [fetchDashSummary]);

  const handleDelete = async () => {
    if (!deleteExpense) return;
    await fetch(`/api/expenses/${deleteExpense.id}`, { method: "DELETE" });
    setDeleteExpense(null);
    fetchExpenses();
    fetchDashSummary();
  };

  const handleEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setFormOpen(true);
  };

  const handleNew = () => {
    setEditingExpense(null);
    setFormOpen(true);
  };

  const handleExportCSV = () => {
    const params = new URLSearchParams();
    params.set("limit", "10000");
    if (search) params.set("search", search);
    if (categoryFilter) params.set("category", categoryFilter);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);

    fetch(`/api/expenses?${params}`)
      .then((r) => r.json())
      .then((data) => {
        const rows: Expense[] = data.expenses ?? [];
        if (rows.length === 0) return;
        const header = "Fecha,Descripcion,Categoria,Monto,Metodo Pago,Referencia,Notas";
        const csv = [
          header,
          ...rows.map((e) =>
            [
              new Date(e.date).toLocaleDateString("es-MX"),
              `"${e.description.replace(/"/g, '""')}"`,
              CATEGORY_CONFIG[e.category]?.label ?? e.category,
              e.amount.toFixed(2),
              PAYMENT_METHOD_CONFIG[e.paymentMethod]?.label ?? e.paymentMethod,
              `"${e.reference.replace(/"/g, '""')}"`,
              `"${e.notes.replace(/"/g, '""')}"`,
            ].join(",")
          ),
        ].join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `gastos-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => {});
  };

  // Find highest single expense for the period
  const highestExpense = expenses.length > 0
    ? expenses.reduce((max, e) => (e.amount > max.amount ? e : max), expenses[0])
    : null;

  return (
    <div className="px-4 md:px-6 pb-6 max-w-7xl mx-auto">
      <PageHeader
        title="Gastos"
        subtitle="Control de gastos y costos operativos"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExportCSV}>
              <Download className="h-4 w-4 mr-1" />
              CSV
            </Button>
            <Button
              className="bg-dm-gold text-white hover:bg-dm-gold/90"
              onClick={handleNew}
            >
              <Plus className="h-4 w-4 mr-1" />
              Nuevo gasto
            </Button>
          </div>
        }
      />

      {/* Period selector */}
      <div className="flex gap-2 mb-4">
        {[7, 30, 90].map((d) => (
          <Button
            key={d}
            variant={periodDays === d ? "default" : "outline"}
            size="sm"
            className={periodDays === d ? "bg-dm-gold text-white hover:bg-dm-gold/90" : ""}
            onClick={() => setPeriodDays(d)}
          >
            {d} días
          </Button>
        ))}
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="Total del periodo"
          value={formatMoney(dashSummary?.totalExpenses ?? 0)}
          icon={<Wallet className="h-4 w-4" />}
        />
        <StatCard
          label="Promedio diario"
          value={formatMoney(dashSummary?.avgDailyExpense ?? 0)}
          icon={<Calendar className="h-4 w-4" />}
        />
        <StatCard
          label="Gasto más alto"
          value={highestExpense ? formatMoney(highestExpense.amount) : "$0.00"}
          subtitle={highestExpense?.description}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Vs. periodo anterior"
          value={`${(dashSummary?.comparisonWithPrevPeriod ?? 0) >= 0 ? "+" : ""}${(dashSummary?.comparisonWithPrevPeriod ?? 0).toFixed(1)}%`}
          icon={
            (dashSummary?.comparisonWithPrevPeriod ?? 0) >= 0
              ? <ArrowUpRight className="h-4 w-4 text-red-500" />
              : <ArrowDownRight className="h-4 w-4 text-green-500" />
          }
          valueClassName={
            (dashSummary?.comparisonWithPrevPeriod ?? 0) >= 0 ? "text-red-500" : "text-green-500"
          }
        />
      </div>

      {/* Chart: expenses by category (horizontal bars) */}
      {dashSummary && Object.keys(dashSummary.expensesByCategory).length > 0 && (
        <Card className="p-4 mb-6">
          <p className="text-sm font-medium text-dm-text mb-3">Gastos por categoría</p>
          <div className="space-y-2">
            {Object.entries(dashSummary.expensesByCategory)
              .sort((a, b) => b[1] - a[1])
              .map(([cat, amount]) => {
                const maxAmount = Math.max(...Object.values(dashSummary.expensesByCategory));
                const pct = maxAmount > 0 ? (amount / maxAmount) * 100 : 0;
                const cfg = CATEGORY_CONFIG[cat] ?? CATEGORY_CONFIG.otro;
                return (
                  <div key={cat} className="flex items-center gap-3">
                    <span className="text-xs text-dm-text-muted w-20 text-right flex-shrink-0">
                      {cfg.label}
                    </span>
                    <div className="flex-1 bg-dm-bg rounded-full h-5 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: cfg.color }}
                      />
                    </div>
                    <span className="text-xs font-medium text-dm-text w-24 text-right flex-shrink-0">
                      {formatMoney(amount)}
                    </span>
                  </div>
                );
              })}
          </div>
        </Card>
      )}

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between mb-4">
        <div className="flex gap-2 flex-1 w-full sm:w-auto flex-wrap">
          <div className="relative flex-1 min-w-0 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
            <Input
              placeholder="Buscar gasto..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9"
            />
          </div>
          <Select value={categoryFilter || "all"} onValueChange={(v) => { setCategoryFilter(v === "all" ? "" : v); setPage(1); }}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Categoría" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {CATEGORY_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            className="w-36"
            placeholder="Desde"
          />
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            className="w-36"
            placeholder="Hasta"
          />
        </div>
      </div>

      {/* Table */}
      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="hidden sm:table-cell">Categoría</TableHead>
              <TableHead className="text-right">Monto</TableHead>
              <TableHead className="hidden md:table-cell">Método pago</TableHead>
              <TableHead className="hidden lg:table-cell">Referencia</TableHead>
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
            ) : expenses.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-dm-text-muted py-8">
                  {search || categoryFilter || dateFrom || dateTo
                    ? "No se encontraron gastos con esos filtros"
                    : "No hay gastos registrados aún"}
                </TableCell>
              </TableRow>
            ) : (
              expenses.map((expense) => {
                const catCfg = CATEGORY_CONFIG[expense.category] ?? CATEGORY_CONFIG.otro;
                const payCfg = PAYMENT_METHOD_CONFIG[expense.paymentMethod] ?? PAYMENT_METHOD_CONFIG.otro;
                return (
                  <TableRow key={expense.id}>
                    <TableCell className="text-sm text-dm-text-muted whitespace-nowrap">
                      {new Date(expense.date).toLocaleDateString("es-MX")}
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-dm-text truncate max-w-[200px] block">
                        {expense.description}
                      </span>
                      {expense.notes && (
                        <span className="text-xs text-dm-text-muted truncate max-w-[200px] block">
                          {expense.notes}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", catCfg.className)}>
                        {catCfg.label}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="font-semibold text-dm-text">{formatMoney(expense.amount)}</span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", payCfg.className)}>
                        {payCfg.label}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-dm-text-muted">
                      {expense.reference || "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(expense)} title="Editar">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600" onClick={() => setDeleteExpense(expense)} title="Eliminar">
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
          <span>{total} gasto{total !== 1 ? "s" : ""} en total</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>{page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Bottom section: category breakdown + monthly trend */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
        {/* Category breakdown (progress bars) */}
        <Card className="p-4">
          <p className="text-sm font-medium text-dm-text mb-3">Distribución por categoría</p>
          <div className="space-y-3">
            {Object.entries(summary.byCategory)
              .sort((a, b) => b[1] - a[1])
              .map(([cat, amount]) => {
                const pct = summary.totalAmount > 0 ? (amount / summary.totalAmount) * 100 : 0;
                const cfg = CATEGORY_CONFIG[cat] ?? CATEGORY_CONFIG.otro;
                return (
                  <div key={cat}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-dm-text-muted">{cfg.label}</span>
                      <span className="text-dm-text font-medium">{formatMoney(amount)} ({pct.toFixed(1)}%)</span>
                    </div>
                    <div className="w-full bg-dm-bg rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: cfg.color }}
                      />
                    </div>
                  </div>
                );
              })}
            {Object.keys(summary.byCategory).length === 0 && (
              <p className="text-xs text-dm-text-muted text-center py-4">Sin datos</p>
            )}
          </div>
        </Card>

        {/* Monthly trend (simple bar chart) */}
        <Card className="p-4">
          <p className="text-sm font-medium text-dm-text mb-3">Tendencia mensual</p>
          {dashSummary && dashSummary.expensesByMonth.length > 0 ? (
            <div className="flex items-end gap-2 h-32">
              {dashSummary.expensesByMonth.map((m) => {
                const maxMonth = Math.max(...dashSummary.expensesByMonth.map((x) => x.total));
                const heightPct = maxMonth > 0 ? (m.total / maxMonth) * 100 : 0;
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-[10px] text-dm-text-muted font-medium">
                      {m.total > 0 ? formatMoney(m.total) : ""}
                    </span>
                    <div className="w-full bg-dm-bg rounded-t flex-1 relative">
                      <div
                        className="absolute bottom-0 w-full bg-dm-gold/80 rounded-t transition-all"
                        style={{ height: `${heightPct}%`, minHeight: m.total > 0 ? "4px" : "0" }}
                      />
                    </div>
                    <span className="text-[10px] text-dm-text-muted">{m.month}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-dm-text-muted text-center py-4">Sin datos</p>
          )}
        </Card>
      </div>

      {/* Create/Edit dialog */}
      <ExpenseFormDialog
        open={formOpen}
        expense={editingExpense}
        onClose={() => { setFormOpen(false); setEditingExpense(null); }}
        onSaved={() => { fetchExpenses(); fetchDashSummary(); }}
      />

      {/* Delete confirmation */}
      <Dialog open={!!deleteExpense} onOpenChange={() => setDeleteExpense(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar gasto</DialogTitle>
            <DialogDescription>
              Se eliminará permanentemente el gasto <strong>&quot;{deleteExpense?.description}&quot;</strong> por {deleteExpense ? formatMoney(deleteExpense.amount) : ""}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteExpense(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDelete}>Eliminar</Button>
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
  subtitle,
  icon,
  valueClassName,
}: {
  label: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-dm-text-muted mb-1">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className={cn("text-2xl font-bold text-dm-text", valueClassName)}>{value}</p>
      {subtitle && (
        <p className="text-xs text-dm-text-muted truncate mt-0.5">{subtitle}</p>
      )}
    </Card>
  );
}

// ── Formulario de gasto ─────────────────────────────────────────────────────

function ExpenseFormDialog({
  open,
  expense,
  onClose,
  onSaved,
}: {
  open: boolean;
  expense: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("otro");
  const [paymentMethod, setPaymentMethod] = useState("efectivo");
  const [date, setDate] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!expense;

  useEffect(() => {
    if (open) {
      if (expense) {
        setDescription(expense.description);
        setAmount(String(expense.amount));
        setCategory(expense.category);
        setPaymentMethod(expense.paymentMethod);
        setDate(expense.date ? new Date(expense.date).toISOString().slice(0, 10) : "");
        setReference(expense.reference);
        setNotes(expense.notes);
      } else {
        setDescription("");
        setAmount("");
        setCategory("otro");
        setPaymentMethod("efectivo");
        setDate(new Date().toISOString().slice(0, 10));
        setReference("");
        setNotes("");
      }
      setError("");
    }
  }, [open, expense]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const amountNum = parseFloat(amount);
    if (!description.trim()) {
      setError("La descripción es obligatoria");
      setSaving(false);
      return;
    }
    if (isNaN(amountNum) || amountNum <= 0) {
      setError("El monto debe ser mayor a 0");
      setSaving(false);
      return;
    }

    const body = {
      description: description.trim(),
      amount: amountNum,
      category,
      paymentMethod,
      date: date ? new Date(date + "T12:00:00").toISOString() : undefined,
      reference: reference.trim(),
      notes: notes.trim(),
    };

    try {
      const url = isEdit ? `/api/expenses/${expense.id}` : "/api/expenses";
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
          <DialogTitle>{isEdit ? "Editar gasto" : "Nuevo gasto"}</DialogTitle>
          <DialogDescription>
            {isEdit ? "Modifica los datos del gasto" : "Registra un nuevo gasto operativo"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="exp-desc">Descripción *</Label>
            <Input
              id="exp-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: Compra de telas para disfraces"
              className="mt-1"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="exp-amount">Monto *</Label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-dm-text-muted text-sm">$</span>
                <Input
                  id="exp-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="pl-7"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="exp-date">Fecha</Label>
              <Input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Categoría</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Método de pago</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="exp-ref">Referencia (factura/recibo)</Label>
            <Input
              id="exp-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Ej: FAC-001234"
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="exp-notes">Notas</Label>
            <textarea
              id="exp-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas adicionales..."
              className="mt-1 w-full rounded-md border border-dm-border bg-dm-surface px-3 py-2 text-sm text-dm-text placeholder:text-dm-text-muted focus:outline-none focus:ring-2 focus:ring-dm-gold/40 min-h-[60px] resize-y"
            />
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving} className="bg-dm-gold text-white hover:bg-dm-gold/90">
              {saving ? "Guardando..." : isEdit ? "Guardar cambios" : "Registrar gasto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
