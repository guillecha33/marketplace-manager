"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

interface Agent {
  id: string;
  name: string;
  status: string;
  lastHeartbeatAt: string | null;
  printerName: string | null;
  printerStatus: string | null;
  version: string | null;
  revokedAt: string | null;
}

export default function MlLabelsSettingsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [newAgentName, setNewAgentName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAgents();
  }, []);

  async function loadAgents() {
    try {
      const res = await fetch("/api/ml-labels/agents");
      if (res.ok) setAgents(await res.json());
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateAgent() {
    const res = await fetch("/api/ml-labels/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newAgentName || "Agente Local" }),
    });
    if (res.ok) {
      const data = await res.json();
      setNewToken(data.token);
      setNewAgentName("");
      loadAgents();
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Configuración ML Labels</h1>

      {/* Agentes de impresión */}
      <section className="mb-8">
        <h2 className="text-lg font-semibold mb-4">Agentes de impresión</h2>

        {newToken && (
          <div className="p-4 mb-4 bg-green-50 border border-green-200 rounded-lg">
            <p className="font-medium text-green-800 mb-2">Agente creado. Guarda este token (no se mostrará de nuevo):</p>
            <code className="block p-2 bg-white border rounded text-sm font-mono break-all select-all">
              {newToken}
            </code>
            <button
              onClick={() => setNewToken(null)}
              className="mt-2 text-sm text-green-700 underline"
            >
              Entendido, ya lo guardé
            </button>
          </div>
        )}

        <div className="flex gap-2 mb-4">
          <input
            type="text"
            value={newAgentName}
            onChange={(e) => setNewAgentName(e.target.value)}
            placeholder="Nombre del agente"
            className="flex-1 px-3 py-2 border border-dm-border rounded bg-dm-surface text-sm"
          />
          <button
            onClick={handleCreateAgent}
            className="flex items-center gap-1 px-4 py-2 text-sm font-medium bg-dm-accent text-white rounded hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Crear agente
          </button>
        </div>

        {loading ? (
          <p className="text-dm-muted">Cargando...</p>
        ) : agents.length === 0 ? (
          <p className="text-dm-muted">No hay agentes registrados.</p>
        ) : (
          <div className="space-y-3">
            {agents.map((agent) => (
              <div key={agent.id} className="p-4 bg-dm-surface rounded-lg border border-dm-border">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{agent.name}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      agent.revokedAt ? "bg-red-100 text-red-700" :
                      agent.status === "online" ? "bg-green-100 text-green-700" :
                      "bg-gray-100 text-gray-600"
                    }`}>
                      {agent.revokedAt ? "Revocado" : agent.status}
                    </span>
                  </div>
                </div>
                {agent.printerName && (
                  <div className="text-sm text-dm-muted">
                    Impresora: {agent.printerName} ({agent.printerStatus || "desconocido"})
                  </div>
                )}
                {agent.lastHeartbeatAt && (
                  <div className="text-xs text-dm-muted">
                    Último heartbeat: {new Date(agent.lastHeartbeatAt).toLocaleString("es-MX")}
                  </div>
                )}
                {agent.version && (
                  <div className="text-xs text-dm-muted">Versión: {agent.version}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Info de configuración */}
      <section>
        <h2 className="text-lg font-semibold mb-4">Variables de entorno requeridas</h2>
        <div className="p-4 bg-dm-surface rounded-lg border border-dm-border text-sm font-mono space-y-1">
          <p>ML_APP_ID=&lt;Client ID de Mercado Libre&gt;</p>
          <p>ML_APP_SECRET=&lt;Client Secret&gt;</p>
          <p>ML_REDIRECT_URI=https://manager.disfracesmary.com/api/ml-labels/callback</p>
          <p>ML_TOKEN_ENCRYPTION_KEY=&lt;64 chars hex&gt;</p>
        </div>
        <p className="text-xs text-dm-muted mt-2">
          Generar clave de cifrado: <code>node -e &quot;console.log(require(&apos;crypto&apos;).randomBytes(32).toString(&apos;hex&apos;))&quot;</code>
        </p>
      </section>
    </div>
  );
}
