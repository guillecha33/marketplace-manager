import { useEffect, useState } from "react";
import type { Group, PublishResult } from "../types";
import { IconExternalLink } from "./Icons";

interface Props {
  groups: Group[];
}

export function TabGroups({ groups }: Props) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [groupStats, setGroupStats] = useState<Record<string, { count: number; last: string | null }>>({});

  useEffect(() => {
    chrome.storage.local.get("publishResults", (data) => {
      const results = (data["publishResults"] as PublishResult[] | undefined) ?? [];
      const stats: Record<string, { count: number; last: string | null }> = {};
      for (const r of results) {
        if (r.groupId) {
          if (!stats[r.groupId]) stats[r.groupId] = { count: 0, last: null };
          stats[r.groupId].count++;
          if (!stats[r.groupId].last || r.timestamp > stats[r.groupId].last!) {
            stats[r.groupId].last = r.timestamp;
          }
        }
      }
      setGroupStats(stats);
    });
  }, []);

  if (groups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2 p-6">
        <svg className="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <p className="text-sm text-center">No hay grupos configurados en Marketplace Manager.</p>
      </div>
    );
  }

  function toggleGroup(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedIds.size === groups.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(groups.map((g) => g.id)));
    }
  }

  function openSelected() {
    for (const group of groups.filter((g) => selectedIds.has(g.id))) {
      chrome.tabs.create({ url: group.fbUrl });
    }
  }

  const nSelected = selectedIds.size;

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-gray-200 flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-gray-500">{groups.length} grupos de Facebook</p>
          {nSelected > 0 && (
            <p className="text-xs text-blue-600">{nSelected} seleccionados</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleAll}
            className="text-xs text-gray-500 hover:text-gray-800"
          >
            {selectedIds.size === groups.length ? "Ninguno" : "Todos"}
          </button>
          {nSelected > 0 && (
            <button
              onClick={openSelected}
              className="flex items-center gap-1 text-xs bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 rounded-md transition-colors"
            >
              <IconExternalLink className="w-3 h-3" />
              Abrir {nSelected > 1 ? `(${nSelected})` : ""}
            </button>
          )}
        </div>
      </div>

      <ul className="flex-1 overflow-y-auto divide-y divide-gray-100">
        {groups.map((group) => {
          const stat = groupStats[group.id];
          const isSelected = selectedIds.has(group.id);
          return (
            <li
              key={group.id}
              className={`p-3 transition-colors cursor-pointer ${
                isSelected ? "bg-blue-50" : "hover:bg-gray-50"
              }`}
              onClick={() => toggleGroup(group.id)}
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleGroup(group.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-0.5 accent-blue-600 flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{group.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{group.city}</p>
                  {group.categories && (
                    <p className="text-xs text-gray-400 mt-0.5">
                      <span className="font-medium">Categorías:</span> {group.categories}
                    </p>
                  )}
                  {group.rules && (
                    <p className="text-xs text-gray-400 mt-0.5 italic truncate">{group.rules}</p>
                  )}
                  {stat && (
                    <p className="text-xs text-green-600 mt-0.5">
                      {stat.count} publicación{stat.count !== 1 ? "es" : ""}
                      {stat.last && ` · última ${new Date(stat.last).toLocaleDateString("es-MX", { dateStyle: "short" })}`}
                    </p>
                  )}
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    chrome.tabs.create({ url: group.fbUrl });
                  }}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 whitespace-nowrap flex-shrink-0 mt-0.5"
                >
                  <IconExternalLink className="w-3 h-3" />
                  Abrir
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
