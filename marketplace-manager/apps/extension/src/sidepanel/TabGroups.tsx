import type { Group } from "../types";
import { IconExternalLink } from "./Icons";

interface Props {
  groups: Group[];
}

export function TabGroups({ groups }: Props) {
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

  function openGroup(url: string) {
    chrome.tabs.create({ url });
  }

  return (
    <div className="overflow-y-auto h-full">
      <div className="p-3 border-b border-gray-200">
        <p className="text-xs text-gray-500">{groups.length} grupos de Facebook</p>
      </div>
      <ul className="divide-y divide-gray-100">
        {groups.map((group) => (
          <li key={group.id} className="p-3 hover:bg-gray-50 transition-colors">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">{group.name}</p>
                <p className="text-xs text-gray-500 mt-0.5">{group.city}</p>
                {group.categories && (
                  <p className="text-xs text-gray-400 mt-0.5">
                    <span className="font-medium">Categorías:</span> {group.categories}
                  </p>
                )}
                {group.rules && (
                  <p className="text-xs text-gray-400 mt-0.5 italic truncate">
                    {group.rules}
                  </p>
                )}
              </div>
              <button
                onClick={() => openGroup(group.fbUrl)}
                className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 whitespace-nowrap flex-shrink-0 mt-0.5"
              >
                <IconExternalLink className="w-3 h-3" />
                Abrir
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
