"use client";

import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { MobileNav } from "@/components/mobile-nav";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // El reproductor TV no usa el layout administrativo.
  // /display/* se renderiza sin sidebar ni barra de navegación.
  if (pathname.startsWith("/display")) {
    return <>{children}</>;
  }

  return (
    <div className="flex h-screen bg-dm-bg">
      {/* Sidebar — solo desktop */}
      <div className="hidden md:flex md:flex-shrink-0">
        <Sidebar />
      </div>

      {/* Contenido principal */}
      <main className="flex-1 overflow-y-auto min-w-0">
        {/* Espacio para la barra inferior en móvil */}
        <div className="pb-16 md:pb-0 min-h-full">
          {children}
        </div>
      </main>

      {/* Navegación inferior — solo móvil */}
      <div className="fixed bottom-0 left-0 right-0 md:hidden z-50">
        <MobileNav />
      </div>
    </div>
  );
}
