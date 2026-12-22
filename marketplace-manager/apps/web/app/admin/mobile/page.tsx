"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Smartphone,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldOff,
  ShieldCheck,
  Link2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

interface MobileDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
  createdBy: { name: string };
}

interface PairingResult {
  code: string;
  expiresAt: string;
  deviceName: string;
}

// Color corporativo DM
const DM_GOLD = "#B88A44";

export default function MobileDevicesPage() {
  const [devices, setDevices] = useState<MobileDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  // Generar código
  const [showPairDialog, setShowPairDialog] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState("");
  const [generating, setGenerating] = useState(false);
  const [pairingResult, setPairingResult] = useState<PairingResult | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);

  // Revocar / eliminar
  const [confirmDelete, setConfirmDelete] = useState<MobileDevice | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<MobileDevice | null>(null);
  const [revoking, setRevoking] = useState(false);

  const showToast = useCallback((msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/mobile/devices");
      if (!res.ok) throw new Error();
      setDevices(await res.json());
    } catch {
      showToast("Error al cargar dispositivos", "err");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  // Countdown para el código de emparejamiento
  useEffect(() => {
    if (!pairingResult) return;
    const expiry = new Date(pairingResult.expiresAt).getTime();
    const update = () => {
      const left = Math.max(0, Math.round((expiry - Date.now()) / 1000));
      setTimeLeft(left);
      if (left === 0) setPairingResult(null);
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [pairingResult]);

  const handleGenerateCode = async () => {
    const name = newDeviceName.trim() || "Dispositivo móvil";
    setGenerating(true);
    try {
      const res = await fetch("/api/admin/mobile/pair-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName: name }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setPairingResult(data);
      setShowPairDialog(false);
      setNewDeviceName("");
      showToast("Código generado. Válido por 10 minutos.");
    } catch {
      showToast("Error al generar código", "err");
    } finally {
      setGenerating(false);
    }
  };

  const executeRevoke = async (device: MobileDevice, revoke: boolean) => {
    setRevoking(true);
    try {
      const res = await fetch(`/api/admin/mobile/devices/${device.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revoke }),
      });
      if (!res.ok) throw new Error();
      const updated = await res.json();
      setDevices((prev) =>
        prev.map((d) =>
          d.id === updated.id ? { ...d, revokedAt: updated.revokedAt } : d
        )
      );
      showToast(revoke ? "Dispositivo revocado" : "Dispositivo restaurado");
    } catch {
      showToast("Error al actualizar dispositivo", "err");
    } finally {
      setRevoking(false);
      setConfirmRevoke(null);
    }
  };

  const handleRevoke = (device: MobileDevice) => {
    const isRevoked = !!device.revokedAt;
    if (!isRevoked) {
      // Revocar → pedir confirmación
      setConfirmRevoke(device);
    } else {
      // Restaurar → acción inmediata (es benigna)
      executeRevoke(device, false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/mobile/devices/${confirmDelete.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      setDevices((prev) => prev.filter((d) => d.id !== confirmDelete.id));
      showToast("Dispositivo eliminado");
      setConfirmDelete(null);
    } catch {
      showToast("Error al eliminar dispositivo", "err");
    } finally {
      setDeleting(false);
    }
  };

  const isRecentlyActive = (lastSeen: string | null) => {
    if (!lastSeen) return false;
    return Date.now() - new Date(lastSeen).getTime() < 2 * 60 * 1000;
  };

  return (
    <div className="px-4 md:px-6 max-w-3xl mx-auto">
      <PageHeader
        title="Dispositivos móviles"
        subtitle="Gestiona los dispositivos Android vinculados al catálogo"
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={loadDevices}
              disabled={loading}
              title="Actualizar lista"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button
              size="sm"
              onClick={() => setShowPairDialog(true)}
              style={{ backgroundColor: DM_GOLD }}
              className="hover:opacity-90 text-white"
            >
              <Plus className="h-4 w-4 mr-1" />
              Vincular dispositivo
            </Button>
          </div>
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

      {/* Código de emparejamiento activo */}
      {pairingResult && (
        <div
          className="mb-6 p-5 rounded-xl border-2 bg-amber-50"
          style={{ borderColor: DM_GOLD }}
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-semibold text-dm-text mb-1">
                Código de vinculación — {pairingResult.deviceName}
              </p>
              <p className="text-xs text-dm-text-muted mb-3">
                En la APK, ve a &quot;Vincular&quot; e ingresa este código:
              </p>
              <div className="flex gap-1.5 flex-wrap">
                {pairingResult.code.split("").map((d, i) => (
                  <span
                    key={i}
                    className="w-10 h-12 flex items-center justify-center text-2xl font-bold bg-white border-2 rounded-lg text-dm-text shadow-sm"
                    style={{ borderColor: DM_GOLD }}
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
            <button
              onClick={() => setPairingResult(null)}
              className="text-dm-text-muted hover:text-dm-text ml-4"
              aria-label="Cerrar"
            >
              <Link2 className="h-5 w-5" />
            </button>
          </div>
          <p className="mt-3 text-xs text-dm-text-muted">
            Expira en{" "}
            <span className={timeLeft < 60 ? "text-red-500 font-bold" : "font-semibold"}>
              {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, "0")}
            </span>
          </p>
          <p className="mt-1 text-xs text-amber-700">
            El código expira en 10 minutos. Uso único — se invalida al vincular.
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
          <Smartphone className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No hay dispositivos móviles vinculados.</p>
          <p className="text-xs mt-1">
            Haz clic en &quot;Vincular dispositivo&quot; para generar un código.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {devices.map((device) => {
            const revoked = !!device.revokedAt;
            const active = isRecentlyActive(device.lastSeenAt);

            return (
              <div
                key={device.id}
                className={`flex items-center gap-4 p-4 rounded-xl border bg-white ${
                  revoked ? "opacity-60 border-red-200" : "border-dm-border"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                    revoked
                      ? "bg-red-50"
                      : active
                      ? "bg-green-100"
                      : "bg-dm-bg"
                  }`}
                >
                  <Smartphone
                    className={`h-5 w-5 ${
                      revoked
                        ? "text-red-400"
                        : active
                        ? "text-green-600"
                        : "text-dm-text-muted"
                    }`}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-dm-text">{device.name}</p>
                    {revoked ? (
                      <Badge variant="destructive" className="text-xs">
                        Revocado
                      </Badge>
                    ) : active ? (
                      <Badge className="text-xs bg-green-100 text-green-700 border-green-200">
                        En línea
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-dm-text-muted mt-0.5">
                    Vinculado por {device.createdBy.name} el{" "}
                    {new Date(device.createdAt).toLocaleDateString("es-MX", {
                      dateStyle: "short",
                    })}
                    {device.lastSeenAt && (
                      <>
                        {" · "}Última actividad:{" "}
                        {new Date(device.lastSeenAt).toLocaleString("es-MX", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </>
                    )}
                    {revoked && device.revokedAt && (
                      <>
                        {" · "}Revocado el{" "}
                        {new Date(device.revokedAt).toLocaleDateString("es-MX", {
                          dateStyle: "short",
                        })}
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRevoke(device)}
                    title={revoked ? "Restaurar acceso" : "Revocar acceso"}
                    className={
                      revoked
                        ? "text-green-600 hover:text-green-700 hover:border-green-300"
                        : "text-amber-600 hover:text-amber-700 hover:border-amber-300"
                    }
                  >
                    {revoked ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <ShieldOff className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-500 hover:text-red-600 hover:border-red-300"
                    onClick={() => setConfirmDelete(device)}
                    title="Eliminar dispositivo"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: generar código de emparejamiento */}
      <Dialog open={showPairDialog} onOpenChange={setShowPairDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Vincular dispositivo móvil</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-dm-text-muted">
            Ingresa un nombre para identificar el dispositivo. Se generará un
            código de 8 dígitos válido por 10 minutos.
          </p>
          <Input
            placeholder="Ej. Samsung S26 de Mary"
            value={newDeviceName}
            onChange={(e) => setNewDeviceName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleGenerateCode()}
          />
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => {
                setShowPairDialog(false);
                setNewDeviceName("");
              }}
            >
              Cancelar
            </Button>
            <Button
              onClick={handleGenerateCode}
              disabled={generating}
              style={{ backgroundColor: DM_GOLD }}
              className="hover:opacity-90 text-white"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Generar código"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación de revocación */}
      <Dialog
        open={confirmRevoke !== null}
        onOpenChange={() => setConfirmRevoke(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Revocar acceso</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-dm-text-muted">
            ¿Revocar el acceso de{" "}
            <strong>{confirmRevoke?.name}</strong>? El dispositivo no podrá
            consultar el catálogo hasta que lo restaures.
          </p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setConfirmRevoke(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmRevoke && executeRevoke(confirmRevoke, true)}
              disabled={revoking}
            >
              {revoking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Revocar"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación de eliminación */}
      <Dialog
        open={confirmDelete !== null}
        onOpenChange={() => setConfirmDelete(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Eliminar dispositivo</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-dm-text-muted">
            ¿Confirmas que quieres eliminar permanentemente{" "}
            <strong>{confirmDelete?.name}</strong>? Esta acción no se puede
            deshacer. El token dejará de ser válido inmediatamente.
          </p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Eliminar"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
