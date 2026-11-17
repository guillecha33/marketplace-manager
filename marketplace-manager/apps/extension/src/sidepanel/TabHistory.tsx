import { useEffect, useState } from "react";
import type { PublishResult } from "../types";
import { fetchListings } from "../api";
import { IconExternalLink } from "./Icons";

interface Props {
  refreshTrigger: number;
}

const STATUS_STYLES: Record<PublishResult["status"], string> = {
  confirmed: "bg-green-100 text-green-700",
  pending: "bg-yellow-100 text-yellow-700",
  skipped: "bg-gray-100 text-gray-500",
};

const STATUS_LABELS: Record<PublishResult["status"], string> = {
  confirmed: "Confirmado",
  pending: "Pendiente",
  skipped: "Omitido",
};

export function TabHistory({ refreshTrigger }: Props) {
  const [results, setResults] = useState<PublishResult[]>([]);
  const [dbCount, setDbCount] = useState<number | null>(null);
  const [dbError, setDbError] = useState(false);

  useEffect(() => {
    chrome.storage.local.get("publishResults", (data) => {
      const stored = (data["publishResults"] as PublishResult[] | undefined) ?? [];
      setResults(stored);
    });

    // Sincronizar con la base de datos del servidor
    fetchListings()
      .then((listings) => setDbCount(listings.length))
      .catch(() => {
        setDbCount(null);
        setDbError(true);
      });
  }, [refreshTrigger]);

  function clearHistory() {
    chrome.storage.local.set({ publishResults: [] });
    setResults([]);
  }

  if (results.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2 p-6">
        <svg className="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <p className="text-sm text-center">No hay publicaciones confirmadas todavía.</p>
        {dbCount !== null && dbCount > 0 && (
          <p className="text-xs text-blue-500 text-center">
            Hay {dbCount} publicaciones guardadas en la base de datos.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between p-3 border-b border-gray-200 gap-2">
        <div className="min-w-0">
          <p className="text-xs text-gray-500">{results.length} en extensión</p>
          {dbCount !== null && !dbError && (
            <p className="text-xs text-blue-500">{dbCount} en base de datos</p>
          )}
        </div>
        <button
          onClick={clearHistory}
          className="text-xs text-red-500 hover:text-red-700 flex-shrink-0"
        >
          Limpiar todo
        </button>
      </div>
      <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
        {results.map((r, idx) => (
          <div key={idx} className="p-3 hover:bg-gray-50 transition-colors">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{r.productTitle}</p>
                <p className="text-xs text-gray-500 truncate">{r.draftTitle}</p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-full ${STATUS_STYLES[r.status]}`}
                  >
                    {STATUS_LABELS[r.status]}
                  </span>
                  <span className="text-xs text-gray-400">
                    {r.destination === "marketplace" ? "Marketplace" : `Grupo: ${r.groupName ?? r.groupId}`}
                  </span>
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  {new Date(r.timestamp).toLocaleString("es-MX", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </p>
                {r.fbUrl && (
                  <p className="text-xs text-gray-400 mt-0.5 truncate font-mono">{r.fbUrl}</p>
                )}
              </div>
              {r.fbUrl && (
                <a
                  href={r.fbUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    e.preventDefault();
                    chrome.tabs.create({ url: r.fbUrl! });
                  }}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 flex-shrink-0 mt-0.5"
                >
                  <IconExternalLink className="w-3 h-3" />
                  Ver
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
