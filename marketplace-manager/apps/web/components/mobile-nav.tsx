"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag, Wand2, Send, Users, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/catalog",   label: "Catálogo",   icon: ShoppingBag },
  { href: "/generator", label: "Generador",  icon: Wand2 },
  { href: "/publisher", label: "Preparar",   icon: Send },
  { href: "/groups",    label: "Grupos",     icon: Users },
  { href: "/inventory", label: "Inventario", icon: BarChart3 },
];

export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav className="bg-dm-surface border-t border-dm-border flex items-stretch safe-bottom">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active =
          pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex-1 flex flex-col items-center justify-center gap-1 py-2.5 px-1 min-w-0 transition-colors",
              active ? "text-dm-gold" : "text-dm-text-muted"
            )}
          >
            <Icon className="h-5 w-5 flex-shrink-0" />
            <span className="text-[10px] font-medium truncate">{item.label}</span>
            {active && (
              <span className="absolute bottom-0 w-6 h-0.5 bg-dm-gold rounded-t-full" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
