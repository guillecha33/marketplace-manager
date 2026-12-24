"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Tv2,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Wifi,
  WifiOff,
  Link2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Device {
  id: string;
  name: string;
  active: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

interface PairingResult {
  code: string;
  expiresAt: string;
  deviceId: string;
  deviceName: string;
}

export default function ShowcaseDevicesPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [pairing, setPairing] = useState<PairingResult | null>(null);
  const [pairingFor, setPairingFor] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<Device | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);

  const showToast = useCallback((msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/showcase/devices");
      if (!res.ok) throw new Error("Error al cargar");
      const data = await res.json();
      setDevices(Array.isArray(data) ? data : []);
    } catch {
      showToast("Error al cargar dispositivos", "err");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { loadDevices(); }, [loadDevices]);

  // Countdown para el código de vinculación
  useEffect(() => {
    if (!pairing) return;
    const expiry = new Date(pairing.expiresAt).getTime();
    const update = () => {
      const left = Math.max(0, Math.round((expiry - Date.now()) / 1000));
      setTimeLeft(left);
      if (left === 0) setPairing(null);
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [pairing]);

  const handleAddDevice = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const res = await fetch("/api/showcase/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      if (!res.ok) throw new Error();
      const device = await res.json();
      setDevices((prev) => [device, ...prev]);
      setNewName("");
      setShowAddDevice(false);
      showToast("Dispositivo creado");

      // Iniciar pairing automáticamente
      await handleGeneratePairing(device.id);
    } catch {
      showToast("Error al crear dispositivo", "err");
    } finally {
      setAdding(false);
    }
  };

  const handleGeneratePairing = async (deviceId: string) => {
    setPairingFor(deviceId);
    try {
      const res = await fetch(`/api/showcase/devices/${deviceId}/pair`, {
        method: "POST",
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPairing(data);
    } catch {
      showToast("Error al generar código", "err");
    } finally {
      setPairingFor(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/showcase/devices/${deleteConfirm.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Error al eliminar");
      setDevices((prev) => prev.filter((d) => d.id !== deleteConfirm.id));
      showToast("Dispositivo eliminado");
      setDeleteConfirm(null);
    } catch {
      showToast("Error al eliminar", "err");
    } finally {
      setDeleting(false);
    }
  };

  const isOnline = (lastSeen: string | null) => {
    if (!lastSeen) return false;
    return Date.now() - new Date(lastSeen).getTime() < 2 * 60 * 1000;
  };

  return (
    <div className="px-4 md:px-6 max-w-3xl mx-auto">
      <PageHeader
        title="Dispositivos TV"
        subtitle="Gestiona los TV Box vinculados a la presentación"
        actions={
          <Button
            size="sm"
            onClick={() => setShowAddDevice(true)}
            className="bg-dm-gold hover:bg-dm-gold-dark text-white"
          >
            <Plus className="h-4 w-4 mr-1" />
            Agregar TV
          </Button>
        }
      />

      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-lg text-white text-sm font-medium ${
            toast.type === "ok" ? "bg-green-600" : "bg-red-600"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
          {toast.msg}
        </div>
      )}

      {/* Código de vinculación activo */}
      {pairing && (
        <div className="mb-6 p-5 rounded-xl border-2 border-dm-gold bg-dm-gold/5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-semibold text-dm-text mb-1">
                Código de vinculación — {pairing.deviceName}
              </p>
              <p className="text-xs text-dm-text-muted mb-3">
                En el TV, abre{" "}
                <code className="bg-dm-bg px-1 rounded text-xs">
                  manager.disfracesmary.com/display/setup
                </code>{" "}
                e ingresa este código:
              </p>
              <div className="flex gap-1.5">
                {pairing.code.split("").map((d, i) => (
                  <span
                    key={i}
                    className="w-10 h-12 flex items-center justify-center text-2xl font-bold bg-white border-2 border-dm-gold rounded-lg text-dm-text shadow-dm-sm"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
            <button onClick={() => setPairing(null)} className="text-dm-text-muted hover:text-dm-text">
              <Tv2 className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-3 text-xs text-dm-text-muted">
            Expira en{" "}
            <span className={timeLeft < 60 ? "text-red-500 font-bold" : ""}>
              {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}
            </span>
          </p>
        </div>
      )}

      {/* Lista de dispositivos */}
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-dm-text-muted" />
        </div>
      ) : devices.length === 0 ? (
        <div className="text-center py-16 text-dm-text-muted">
          <Tv2 className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No hay TV vinculadas aún.</p>
          <p className="text-xs mt-1">Haz clic en &quot;Agregar TV&quot; para vincular un dispositivo.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {devices.map((device) => {
            const online = isOnline(device.lastSeenAt);
            return (
              <div
                key={device.id}
                className="flex items-center gap-4 p-4 rounded-xl border border-dm-border bg-white"
              >
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                    online ? "bg-green-100" : "bg-dm-bg"
                  }`}
                >
                  {online ? (
                    <Wifi className="h-5 w-5 text-green-600" />
                  ) : (
                    <WifiOff className="h-5 w-5 text-dm-text-muted" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-dm-text">{device.name}</p>
                  <p className="text-xs text-dm-text-muted">
                    {device.active ? (
                      online ? (
                        <span className="text-green-600">En línea</span>
                      ) : device.lastSeenAt ? (
                        `Última vez: ${new Date(device.lastSeenAt).toLocaleString("es-MX", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}`
                      ) : (
                        "Vinculado — sin actividad aún"
                      )
                    ) : (
                      "Pendiente de vinculación"
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleGeneratePairing(device.id)}
                    disabled={pairingFor === device.id}
                    title="Generar código de vinculación"
                  >
                    {pairingFor === device.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadDevices}
                    title="Actualizar estado"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-500 hover:text-red-600 hover:border-red-300"
                    onClick={() => setDeleteConfirm(device)}
                    title="Revocar dispositivo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: agregar dispositivo */}
      <Dialog open={showAddDevice} onOpenChange={setShowAddDevice}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Agregar TV Box</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-dm-text-muted">
            Ponle un nombre para identificarla en el sistema.
          </p>
          <Input
            placeholder="Ej. Mi televisión"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddDevice()}
          />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setShowAddDevice(false)}>
              Cancelar
            </Button>
            <Button
              onClick={handleAddDevice}
              disabled={adding || !newName.trim()}
              className="bg-dm-gold hover:bg-dm-gold-dark text-white"
            >
              {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : "Crear y vincular"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación de revocación */}
      <Dialog
        open={deleteConfirm !== null}
        onOpenChange={() => setDeleteConfirm(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Revocar dispositivo</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-dm-text-muted">
            ¿Confirmas que quieres revocar{" "}
            <strong>{deleteConfirm?.name}</strong>? El token dejará de ser
            válido inmediatamente y el dispositivo perderá acceso.
          </p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Revocar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
