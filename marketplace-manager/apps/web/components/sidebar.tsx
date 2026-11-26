"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ShoppingBag,
  Wand2,
  Send,
  Users,
  BarChart3,
  Plus,
  Home,
  Tv2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const BASE_NAV_ITEMS = [
  { href: "/dashboard", label: "Inicio",     icon: Home },
  { href: "/catalog",   label: "Catálogo",   icon: ShoppingBag },
  { href: "/generator", label: "Generador",  icon: Wand2 },
  { href: "/publisher", label: "Preparador", icon: Send },
  { href: "/groups",    label: "Grupos",     icon: Users },
  { href: "/inventory", label: "Inventario", icon: BarChart3 },
];

const TV_NAV_ITEM = { href: "/showcase", label: "TV", icon: Tv2 };

interface SidebarProps {
  role?: string;
}

export function Sidebar({ role }: SidebarProps) {
  const pathname = usePathname();
  const navItems = role === "ADMIN"
    ? [...BASE_NAV_ITEMS, TV_NAV_ITEM]
    : BASE_NAV_ITEMS;

  return (
    <aside className="w-60 bg-dm-surface border-r border-dm-border flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-dm-border flex items-center gap-3">
        <div className="relative w-9 h-9 flex-shrink-0">
          <Image
            src="/logo-dm.png"
            alt="Disfraces Mary"
            fill
            className="object-contain"
            onError={() => {}}
          />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-dm-text leading-tight truncate">
            Disfraces Mary
          </p>
          <p className="text-[10px] text-dm-text-muted uppercase tracking-widest mt-0.5">
            Marketplace
          </p>
        </div>
      </div>

      {/* Acción rápida */}
      <div className="px-4 pt-4 pb-2">
        <Link
          href="/catalog/quick-add"
          className={cn(
            "flex items-center justify-center gap-2 w-full py-2.5 px-4",
            "bg-dm-gold text-white text-sm font-medium rounded-lg",
            "hover:bg-dm-gold-dark transition-colors shadow-dm-sm",
            "focus:outline-none focus:ring-2 focus:ring-dm-gold/40"
          )}
        >
          <Plus className="h-4 w-4" />
          Registrar producto
        </Link>
      </div>

      {/* Navegación */}
      <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                active
                  ? "bg-dm-surface-2 text-dm-gold font-semibold"
                  : "text-dm-text-muted hover:bg-dm-bg hover:text-dm-text"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 flex-shrink-0",
                  active ? "text-dm-gold" : "text-dm-text-muted"
                )}
              />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-dm-border">
        <p className="text-xs text-dm-text-muted">v1.0 · Local</p>
      </div>
    </aside>
  );
}
