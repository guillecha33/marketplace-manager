"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag, Wand2, Send, Users, BarChart3, Tv2, QrCode, Tag, ShoppingCart, Megaphone, Wallet, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";

const BASE_NAV_ITEMS = [
  { href: "/catalog",   label: "Catálogo",   icon: ShoppingBag },
  { href: "/generator", label: "Generador",  icon: Wand2 },
  { href: "/publisher", label: "Preparar",   icon: Send },
  { href: "/publish-queue", label: "Cola", icon: ListOrdered },
  { href: "/groups",    label: "Grupos",     icon: Users },
  { href: "/inventory", label: "Inventario", icon: BarChart3 },
];

const TV_NAV_ITEM = { href: "/showcase", label: "TV", icon: Tv2 };
const QR_NAV_ITEM = { href: "/qr", label: "QR", icon: QrCode };
const PROMOS_NAV_ITEM = { href: "/promotions", label: "Promos", icon: Tag };
const ORDERS_NAV_ITEM = { href: "/orders", label: "Pedidos", icon: ShoppingCart };
const CAMPAIGNS_NAV_ITEM = { href: "/campaigns", label: "Campanas", icon: Megaphone };
const EXPENSES_NAV_ITEM = { href: "/expenses", label: "Gastos", icon: Wallet };
const REPORTS_NAV_ITEM = { href: "/reports", label: "Reportes", icon: BarChart3 };

interface MobileNavProps {
  role?: string;
}

export function MobileNav({ role }: MobileNavProps) {
  const pathname = usePathname();
  const canShowcase = role === "ADMIN" || role === "CATALOG_MANAGER";
  const navItems = canShowcase
    ? [...BASE_NAV_ITEMS, TV_NAV_ITEM, QR_NAV_ITEM, PROMOS_NAV_ITEM, ORDERS_NAV_ITEM, CAMPAIGNS_NAV_ITEM, EXPENSES_NAV_ITEM, REPORTS_NAV_ITEM]
    : BASE_NAV_ITEMS;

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
