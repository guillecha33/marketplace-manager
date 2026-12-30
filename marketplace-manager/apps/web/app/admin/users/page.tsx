"use client";

import { useEffect, useState, useCallback } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, Search, Users, Shield, UserX, Lock, Unlock, Eye, Pencil,
  KeyRound, LogOut, Copy, Check, ShieldAlert, UserCheck, Ban,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface UserView {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  lastLoginAt: string | null;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AuditEntry {
  id: string;
  action: string;
  details: string;
  createdAt: string;
  actor: { name: string; email: string };
}

interface Stats {
  total: number;
  active: number;
  inactive: number;
  blocked: number;
  admins: number;
}

const ROLE_LABELS: Record<string, { label: string; color: string }> = {
  ADMIN: { label: "Administrador", color: "bg-purple-100 text-purple-700" },
  CATALOG_MANAGER: { label: "Gestor de catálogo", color: "bg-blue-100 text-blue-700" },
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  active: { label: "Activo", color: "bg-green-100 text-green-700" },
  inactive: { label: "Inactivo", color: "bg-gray-100 text-gray-600" },
  blocked: { label: "Bloqueado", color: "bg-red-100 text-red-700" },
};

const ACTION_LABELS: Record<string, string> = {
  created: "Creado",
  updated: "Editado",
  activated: "Activado",
  deactivated: "Desactivado",
  blocked: "Bloqueado",
  unblocked: "Desbloqueado",
  role_changed: "Rol cambiado",
  password_reset: "Contraseña restablecida",
  password_changed: "Contraseña cambiada",
  sessions_revoked: "Sesiones revocadas",
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserView[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [detailUser, setDetailUser] = useState<UserView | null>(null);
  const [editUser, setEditUser] = useState<UserView | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [resetResult, setResetResult] = useState<{ password: string; userName: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Create form
  const [createForm, setCreateForm] = useState({ name: "", email: "", password: "", role: "CATALOG_MANAGER" });
  const [createLoading, setCreateLoading] = useState(false);

  // Edit form
  const [editForm, setEditForm] = useState({ name: "", email: "", role: "", status: "" });
  const [editLoading, setEditLoading] = useState(false);

  const { toast } = useToast();

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: page.toString(), limit: "50" });
    if (search) params.set("search", search);
    if (roleFilter) params.set("role", roleFilter);
    if (statusFilter) params.set("status", statusFilter);

    try {
      const res = await fetch(`/api/admin/users?${params}`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users);
        setTotal(data.total);
        setStats(data.stats);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  async function handleCreate() {
    setCreateLoading(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: "Usuario creado", description: `${data.name} (${data.email})` });
      setCreateOpen(false);
      setCreateForm({ name: "", email: "", password: "", role: "CATALOG_MANAGER" });
      loadUsers();
    } finally {
      setCreateLoading(false);
    }
  }

  async function handleViewDetail(userId: string) {
    const res = await fetch(`/api/admin/users/${userId}`);
    if (res.ok) {
      const data = await res.json();
      setDetailUser(data.user);
      setAuditLogs(data.auditLogs);
    }
  }

  function openEdit(user: UserView) {
    setEditForm({ name: user.name, email: user.email, role: user.role, status: user.status });
    setEditUser(user);
  }

  async function handleEdit() {
    if (!editUser) return;
    setEditLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${editUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: "Usuario actualizado" });
      setEditUser(null);
      loadUsers();
    } finally {
      setEditLoading(false);
    }
  }

  async function handleResetPassword(user: UserView) {
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_password" }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Error", description: data.error, variant: "destructive" });
      return;
    }
    setResetResult({ password: data.temporaryPassword, userName: user.name });
    setCopied(false);
  }

  async function handleRevokeSessions(user: UserView) {
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke_sessions" }),
    });
    const data = await res.json();
    if (res.ok) {
      toast({ title: "Sesiones revocadas", description: `Las sesiones de ${user.name} fueron invalidadas` });
    } else {
      toast({ title: "Error", description: data.error, variant: "destructive" });
    }
  }

  async function handleStatusChange(user: UserView, newStatus: string) {
    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    const data = await res.json();
    if (res.ok) {
      toast({ title: `Usuario ${STATUS_LABELS[newStatus]?.label?.toLowerCase() || newStatus}` });
      loadUsers();
      if (detailUser?.id === user.id) handleViewDetail(user.id);
    } else {
      toast({ title: "Error", description: data.error, variant: "destructive" });
    }
  }

  function copyPassword() {
    if (resetResult) {
      navigator.clipboard.writeText(resetResult.password);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  }

  const totalPages = Math.ceil(total / 50);

  return (
    <div className="page-padding max-w-screen-lg mx-auto space-y-6">
      <PageHeader
        title="Usuarios"
        subtitle="Administración de cuentas y permisos"
        actions={
          <Button onClick={() => setCreateOpen(true)} className="bg-dm-gold hover:bg-dm-gold-dark text-white">
            <Plus className="h-4 w-4 mr-1.5" />
            Nuevo usuario
          </Button>
        }
      />

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="Total" value={stats.total} icon={Users} />
          <StatCard label="Activos" value={stats.active} icon={UserCheck} color="text-green-600" />
          <StatCard label="Inactivos" value={stats.inactive} icon={UserX} color="text-gray-500" />
          <StatCard label="Bloqueados" value={stats.blocked} icon={Ban} color="text-red-600" />
          <StatCard label="Admins" value={stats.admins} icon={Shield} color="text-purple-600" />
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-0 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dm-text-muted" />
          <Input
            placeholder="Buscar por nombre o correo..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
        <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue placeholder="Todos los roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los roles</SelectItem>
            <SelectItem value="ADMIN">Administrador</SelectItem>
            <SelectItem value="CATALOG_MANAGER">Gestor catálogo</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Todos los estados" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="active">Activos</SelectItem>
            <SelectItem value="inactive">Inactivos</SelectItem>
            <SelectItem value="blocked">Bloqueados</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabla */}
      {loading ? (
        <div className="card-base p-8 text-center text-dm-text-muted">Cargando...</div>
      ) : users.length === 0 ? (
        <div className="card-base p-8 text-center text-dm-text-muted">
          {search || roleFilter || statusFilter ? "Sin resultados con esos filtros" : "No hay usuarios"}
        </div>
      ) : (
        <div className="card-base overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Usuario</TableHead>
                <TableHead className="hidden sm:table-cell">Rol</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="hidden md:table-cell">Último acceso</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => {
                const roleCfg = ROLE_LABELS[user.role] || { label: user.role, color: "bg-gray-100 text-gray-600" };
                const statusCfg = STATUS_LABELS[user.status] || { label: user.status, color: "bg-gray-100 text-gray-600" };
                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-dm-text truncate">{user.name}</p>
                        <p className="text-xs text-dm-text-muted truncate">{user.email}</p>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className={cn("px-2 py-0.5 rounded text-xs font-medium", roleCfg.color)}>
                        {roleCfg.label}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className={cn("px-2 py-0.5 rounded text-xs font-medium", statusCfg.color)}>
                        {statusCfg.label}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-dm-text-muted">
                      {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Nunca"}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleViewDetail(user.id)} title="Ver detalle">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(user)} title="Editar">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleResetPassword(user)} title="Restablecer contraseña">
                          <KeyRound className="h-3.5 w-3.5" />
                        </Button>
                        {user.status === "active" ? (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500" onClick={() => handleStatusChange(user, "blocked")} title="Bloquear">
                            <Lock className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" onClick={() => handleStatusChange(user, "active")} title="Activar">
                            <Unlock className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Paginación */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-dm-text-muted">Página {page} de {totalPages}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>← Anterior</Button>
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>Siguiente →</Button>
          </div>
        </div>
      )}

      {/* Dialog: Crear usuario */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo usuario</DialogTitle>
            <DialogDescription>Crea una nueva cuenta de usuario para el Manager.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Nombre completo</Label>
              <Input value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="Nombre del usuario" />
            </div>
            <div className="space-y-1">
              <Label>Correo electrónico</Label>
              <Input type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} placeholder="correo@ejemplo.com" />
            </div>
            <div className="space-y-1">
              <Label>Contraseña inicial</Label>
              <Input type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} placeholder="Mínimo 8 caracteres" />
            </div>
            <div className="space-y-1">
              <Label>Rol</Label>
              <Select value={createForm.role} onValueChange={(v) => setCreateForm({ ...createForm, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Administrador</SelectItem>
                  <SelectItem value="CATALOG_MANAGER">Gestor de catálogo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={createLoading || !createForm.name || !createForm.email || !createForm.password} className="bg-dm-gold hover:bg-dm-gold-dark text-white">
              {createLoading ? "Creando..." : "Crear usuario"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Editar usuario */}
      <Dialog open={!!editUser} onOpenChange={() => setEditUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Editar usuario</DialogTitle>
            <DialogDescription>Modifica los datos de {editUser?.name}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Nombre completo</Label>
              <Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Correo electrónico</Label>
              <Input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Rol</Label>
                <Select value={editForm.role} onValueChange={(v) => setEditForm({ ...editForm, role: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADMIN">Administrador</SelectItem>
                    <SelectItem value="CATALOG_MANAGER">Gestor de catálogo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Estado</Label>
                <Select value={editForm.status} onValueChange={(v) => setEditForm({ ...editForm, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Activo</SelectItem>
                    <SelectItem value="inactive">Inactivo</SelectItem>
                    <SelectItem value="blocked">Bloqueado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditUser(null)}>Cancelar</Button>
            <Button onClick={handleEdit} disabled={editLoading} className="bg-dm-gold hover:bg-dm-gold-dark text-white">
              {editLoading ? "Guardando..." : "Guardar cambios"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Detalle de usuario */}
      <Dialog open={!!detailUser} onOpenChange={() => setDetailUser(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detailUser?.name}</DialogTitle>
            <DialogDescription>{detailUser?.email}</DialogDescription>
          </DialogHeader>
          {detailUser && (
            <div className="space-y-6">
              {/* Info */}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-dm-text-muted text-xs">Rol</p>
                  <span className={cn("px-2 py-0.5 rounded text-xs font-medium", ROLE_LABELS[detailUser.role]?.color)}>
                    {ROLE_LABELS[detailUser.role]?.label || detailUser.role}
                  </span>
                </div>
                <div>
                  <p className="text-dm-text-muted text-xs">Estado</p>
                  <span className={cn("px-2 py-0.5 rounded text-xs font-medium", STATUS_LABELS[detailUser.status]?.color)}>
                    {STATUS_LABELS[detailUser.status]?.label || detailUser.status}
                  </span>
                </div>
                <div>
                  <p className="text-dm-text-muted text-xs">Creado</p>
                  <p className="font-medium">{new Date(detailUser.createdAt).toLocaleDateString("es-MX")}</p>
                </div>
                <div>
                  <p className="text-dm-text-muted text-xs">Último acceso</p>
                  <p className="font-medium">{detailUser.lastLoginAt ? new Date(detailUser.lastLoginAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Nunca"}</p>
                </div>
              </div>

              {detailUser.mustChangePassword && (
                <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                  <ShieldAlert className="h-4 w-4 flex-shrink-0" />
                  Debe cambiar contraseña en el siguiente inicio de sesión
                </div>
              )}

              {/* Acciones de seguridad */}
              <div>
                <h3 className="text-sm font-semibold text-dm-text mb-2">Seguridad</h3>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => handleResetPassword(detailUser)}>
                    <KeyRound className="h-3.5 w-3.5 mr-1.5" />
                    Restablecer contraseña
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleRevokeSessions(detailUser)}>
                    <LogOut className="h-3.5 w-3.5 mr-1.5" />
                    Revocar sesiones
                  </Button>
                  {detailUser.status === "active" ? (
                    <Button variant="outline" size="sm" className="text-red-600 hover:text-red-700" onClick={() => handleStatusChange(detailUser, "blocked")}>
                      <Lock className="h-3.5 w-3.5 mr-1.5" />
                      Bloquear
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" className="text-green-600 hover:text-green-700" onClick={() => handleStatusChange(detailUser, "active")}>
                      <Unlock className="h-3.5 w-3.5 mr-1.5" />
                      Activar
                    </Button>
                  )}
                </div>
              </div>

              {/* Historial de auditoría */}
              {auditLogs.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-dm-text mb-2">Historial</h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="flex items-start gap-2 text-xs py-1.5 border-b border-dm-border last:border-0">
                        <span className="text-dm-text-muted whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <span className="font-medium text-dm-text">{ACTION_LABELS[log.action] || log.action}</span>
                        <span className="text-dm-text-muted">por {log.actor.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog: Contraseña temporal */}
      <Dialog open={!!resetResult} onOpenChange={() => setResetResult(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Contraseña restablecida</DialogTitle>
            <DialogDescription>
              Contraseña temporal para {resetResult?.userName}. Se mostrará una sola vez.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 p-3 bg-dm-surface-2 rounded-lg font-mono text-sm">
            <span className="flex-1 break-all select-all">{resetResult?.password}</span>
            <Button variant="ghost" size="icon" className="h-8 w-8 flex-shrink-0" onClick={copyPassword}>
              {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-amber-600">El usuario deberá cambiarla en su próximo inicio de sesión.</p>
          <DialogFooter>
            <Button onClick={() => setResetResult(null)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: number; icon: React.ElementType; color?: string }) {
  return (
    <div className="card-base p-4 flex items-center gap-3">
      <div className="w-9 h-9 rounded-lg bg-dm-surface-2 flex items-center justify-center flex-shrink-0">
        <Icon className={cn("h-4 w-4", color || "text-dm-gold")} />
      </div>
      <div>
        <p className="text-xl font-bold text-dm-text">{value}</p>
        <p className="text-xs text-dm-text-muted">{label}</p>
      </div>
    </div>
  );
}
