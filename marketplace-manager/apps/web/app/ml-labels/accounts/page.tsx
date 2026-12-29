"use client";

import { useEffect, useState } from "react";
import { Wifi, WifiOff, AlertTriangle, RefreshCw, Unplug, Pencil, Check, X } from "lucide-react";

interface Account {
  id: string;
  slot: number;
  name: string;
  browserRef: string;
  mlUserId: string | null;
  mlNickname: string | null;
  status: string;
  lastError: string | null;
  lastSyncAt: string | null;
  tokenExpiresAt: string | null;
}

export default function MlLabelsAccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [editName, setEditName] = useState("");

  useEffect(() => {
    loadAccounts();
  }, []);

  async function loadAccounts() {
    try {
      const res = await fetch("/api/ml-labels/accounts");
      if (res.ok) setAccounts(await res.json());
    } finally {
      setLoading(false);
    }
  }

  async function handleConnect(slot: number) {
    window.location.href = `/api/ml-labels/auth/${slot}`;
  }

  async function handleDisconnect(slot: number) {
    if (!confirm(`¿Desconectar ML ${slot}? El historial se conservará.`)) return;
    setActionLoading(slot);
    try {
      await fetch(`/api/ml-labels/accounts/${slot}/disconnect`, { method: "POST" });
      await loadAccounts();
    } finally {
      setActionLoading(null);
    }
  }

  async function handleReconnect(slot: number) {
    setActionLoading(slot);
    try {
      const res = await fetch(`/api/ml-labels/accounts/${slot}/reconnect`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        window.location.href = data.authUrl;
      }
    } finally {
      setActionLoading(null);
    }
  }

  function startEditing(account: Account) {
    setEditingSlot(account.slot);
    setEditName(account.name);
  }

  function cancelEditing() {
    setEditingSlot(null);
    setEditName("");
  }

  async function saveAccountName(slot: number) {
    if (!editName.trim()) return;
    try {
      await fetch(`/api/ml-labels/accounts/${slot}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName.trim() }),
      });
      setEditingSlot(null);
      setEditName("");
      await loadAccounts();
    } catch {
      // silently fail
    }
  }

  const statusColors: Record<string, string> = {
    connected: "text-green-600",
    disconnected: "text-gray-400",
    expired: "text-amber-500",
    error: "text-red-500",
    refreshing: "text-blue-500",
  };

  const statusLabels: Record<string, string> = {
    connected: "Conectada",
    disconnected: "Desconectada",
    expired: "Token expirado",
    error: "Error",
    refreshing: "Renovando...",
  };

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-6">Cuentas Mercado Libre</h1>
        <p className="text-dm-muted">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Cuentas Mercado Libre</h1>

      <div className="grid gap-4">
        {accounts.map((account) => (
          <div
            key={account.slot}
            className="p-5 bg-dm-surface rounded-lg border border-dm-border"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                {editingSlot === account.slot ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveAccountName(account.slot);
                        if (e.key === "Escape") cancelEditing();
                      }}
                      className="px-2 py-1 text-lg font-semibold border border-dm-border rounded bg-white w-48"
                      autoFocus
                    />
                    <button
                      onClick={() => saveAccountName(account.slot)}
                      className="p-1 text-green-600 hover:bg-green-50 rounded"
                      title="Guardar"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      onClick={cancelEditing}
                      className="p-1 text-gray-400 hover:bg-gray-100 rounded"
                      title="Cancelar"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="text-lg font-semibold">{account.name}</div>
                    <button
                      onClick={() => startEditing(account)}
                      className="p-1 text-dm-muted hover:text-dm-accent rounded"
                      title="Editar nombre"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                <span
                  className={`flex items-center gap-1 text-sm ${statusColors[account.status] || "text-gray-400"}`}
                >
                  {account.status === "connected" ? (
                    <Wifi className="h-4 w-4" />
                  ) : account.status === "error" ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <WifiOff className="h-4 w-4" />
                  )}
                  {statusLabels[account.status] || account.status}
                </span>
              </div>

              <div className="flex gap-2">
                {account.status === "disconnected" && (
                  <button
                    onClick={() => handleConnect(account.slot)}
                    disabled={actionLoading === account.slot}
                    className="px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 shadow-sm"
                  >
                    Conectar
                  </button>
                )}
                {account.status === "connected" && (
                  <button
                    onClick={() => handleDisconnect(account.slot)}
                    disabled={actionLoading === account.slot}
                    className="px-3 py-1.5 text-sm font-medium text-red-600 border border-red-300 rounded hover:bg-red-50 disabled:opacity-50 flex items-center gap-1"
                  >
                    <Unplug className="h-3.5 w-3.5" /> Desconectar
                  </button>
                )}
                {(account.status === "error" || account.status === "expired") && (
                  <button
                    onClick={() => handleReconnect(account.slot)}
                    disabled={actionLoading === account.slot}
                    className="px-3 py-1.5 text-sm font-medium bg-amber-500 text-white rounded hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Reconectar
                  </button>
                )}
              </div>
            </div>

            {account.mlNickname && (
              <div className="text-sm text-dm-muted mb-1">
                Vendedor: <span className="font-medium text-dm-text">{account.mlNickname}</span>
                {account.mlUserId && (
                  <span className="ml-2 text-xs">ID: {account.mlUserId}</span>
                )}
              </div>
            )}

            {account.lastSyncAt && (
              <div className="text-xs text-dm-muted">
                Última consulta: {new Date(account.lastSyncAt).toLocaleString("es-MX")}
              </div>
            )}

            {account.lastError && (
              <div className="mt-2 text-xs text-red-500 bg-red-50 p-2 rounded">
                {account.lastError}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
