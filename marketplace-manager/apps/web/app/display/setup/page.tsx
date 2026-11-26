"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Tv2, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

export default function DisplaySetupPage() {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 8 || !deviceId.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/display/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, deviceId: deviceId.trim() }),
      });

      if (!res.ok) {
        const data = await res.json();
        if (res.status === 429) {
          setError("Demasiados intentos. Espera 15 minutos.");
        } else {
          setError(data.error ?? "Código inválido o expirado");
        }
        return;
      }

      setSuccess(true);
      // Esperar 1.5s para que el usuario vea el éxito, luego ir al reproductor
      setTimeout(() => router.push("/display/player"), 1500);
    } catch {
      setError("Error de conexión. Verifica la red.");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <CheckCircle2 className="h-16 w-16 text-green-400 mx-auto mb-4" />
          <p className="text-xl font-semibold">Vinculación exitosa</p>
          <p className="text-white/60 mt-2">Iniciando reproductor…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Tv2 className="h-12 w-12 text-white/60 mx-auto mb-3" />
          <h1 className="text-2xl font-bold">Vincular dispositivo</h1>
          <p className="text-white/60 mt-1 text-sm">
            Ingresa el ID del dispositivo y el código que muestra el administrador
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-white/80 mb-1">
              ID del dispositivo
            </label>
            <input
              type="text"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="Pegado desde el panel de admin"
              className="w-full px-3 py-2.5 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-white/40 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/80 mb-1">
              Código de 8 dígitos
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="12345678"
              className="w-full px-3 py-2.5 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-white/40 text-2xl tracking-widest text-center font-mono"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 text-red-400 text-sm">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || code.length !== 8 || !deviceId.trim()}
            className="w-full py-3 rounded-lg bg-white text-black font-semibold text-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white/90 transition-colors flex items-center justify-center gap-2"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Vincular"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
