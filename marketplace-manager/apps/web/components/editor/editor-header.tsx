"use client";

import { signOut } from "next-auth/react";

interface EditorHeaderProps {
  userName: string;
}

export function EditorHeader({ userName }: EditorHeaderProps) {
  return (
    <header
      className="sticky top-0 z-50 bg-white shadow-sm border-b border-gray-100"
    >
      <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <span className="text-lg">📦</span>
          <span className="font-semibold text-gray-900 text-sm">Publicador</span>
        </div>

        {/* Usuario + botón salir */}
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500 truncate max-w-[120px]">{userName}</span>
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="text-xs font-medium text-purple-600 hover:text-purple-800
                       border border-purple-200 hover:border-purple-400
                       px-3 py-1.5 rounded-md transition-colors"
          >
            Salir
          </button>
        </div>
      </div>
    </header>
  );
}
