"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import {
  ShoppingBag, Wand2, Send, Users, BarChart3, Tv2, QrCode, Tag,
  ShoppingCart, Megaphone, Wallet, ListOrdered, Home, Building2,
  ClipboardList, ScanBarcode, MessageSquare, RotateCcw, Tags, Printer,
  MoreHorizontal, X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const PRIMARY_ITEMS = [
  { href: "/dashboard", label: "Inicio",     icon: Home },
  { href: "/catalog",   label: "Catálogo",   icon: ShoppingBag },
  { href: "/orders",    label: "Pedidos",     icon: ShoppingCart },
  { href: "/inventory", label: "Inventario",  icon: BarChart3 },
];

const SECONDARY_ITEMS = [
  { href: "/generator",      label: "Generador",    icon: Wand2 },
  { href: "/publisher",      label: "Preparador",   icon: Send },
  { href: "/publish-queue",  label: "Cola",          icon: ListOrdered },
  { href: "/groups",         label: "Grupos",        icon: Users },
  { href: "/scan",           label: "Escáner",       icon: ScanBarcode },
  { href: "/assistant",      label: "Asistente",     icon: MessageSquare },
  { href: "/showcase",       label: "TV",            icon: Tv2 },
  { href: "/qr",             label: "Códigos QR",    icon: QrCode },
  { href: "/promotions",     label: "Promociones",   icon: Tag },
  { href: "/campaigns",      label: "Campañas",      icon: Megaphone },
  { href: "/expenses",       label: "Gastos",        icon: Wallet },
  { href: "/suppliers",      label: "Proveedores",   icon: Building2 },
  { href: "/purchase-orders",label: "Compras",        icon: ClipboardList },
  { href: "/returns",        label: "Devoluciones",  icon: RotateCcw },
  { href: "/labels",         label: "Etiquetas",     icon: Tags },
  { href: "/reports",        label: "Reportes",      icon: BarChart3 },
  { href: "/ml-labels",      label: "ML Labels",     icon: Printer },
  { href: "/customers",      label: "Clientes",      icon: Users },
];

interface MobileNavProps {
  role?: string;
}

export function MobileNav({ role }: MobileNavProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const canShowcase = role === "ADMIN" || role === "CATALOG_MANAGER";

  const secondaryItems = canShowcase ? SECONDARY_ITEMS : SECONDARY_ITEMS.filter(
    (item) => ["/generator", "/publisher", "/publish-queue", "/groups", "/scan", "/assistant"].includes(item.href)
  );

  // Check if active route is in secondary items
  const activeInSecondary = secondaryItems.some(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/")
  );

  // Close more menu on route change
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // Close on escape
  useEffect(() => {
    if (!moreOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [moreOpen]);

  return (
    <>
      {/* Overlay + Grid menu */}
      {moreOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="absolute bottom-16 left-0 right-0 safe-bottom bg-dm-surface border-t border-dm-border rounded-t-2xl shadow-lg animate-in slide-in-from-bottom-4 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-dm-border">
              <span className="text-sm font-semibold text-dm-text">Más opciones</span>
              <button
                onClick={() => setMoreOpen(false)}
                className="p-1 rounded-md text-dm-text-muted hover:bg-dm-bg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1 p-3 max-h-[60vh] overflow-y-auto">
              {secondaryItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex flex-col items-center gap-1.5 py-3 px-1 rounded-xl transition-colors",
                      active
                        ? "bg-dm-gold/10 text-dm-gold"
                        : "text-dm-text-muted hover:bg-dm-bg"
                    )}
                  >
                    <Icon className="h-5 w-5 flex-shrink-0" />
                    <span className="text-[10px] font-medium text-center leading-tight">
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bottom nav bar */}
      <nav className="bg-dm-surface border-t border-dm-border flex items-stretch safe-bottom">
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex-1 flex flex-col items-center justify-center gap-1 py-2.5 px-1 min-w-0 relative transition-colors",
                active ? "text-dm-gold" : "text-dm-text-muted"
              )}
            >
              <Icon className="h-5 w-5 flex-shrink-0" />
              <span className="text-[10px] font-medium truncate">{item.label}</span>
              {active && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-dm-gold rounded-t-full" />
              )}
            </Link>
          );
        })}

        {/* More button */}
        <button
          onClick={() => setMoreOpen(!moreOpen)}
          className={cn(
            "flex-1 flex flex-col items-center justify-center gap-1 py-2.5 px-1 min-w-0 relative transition-colors",
            moreOpen || activeInSecondary ? "text-dm-gold" : "text-dm-text-muted"
          )}
        >
          <MoreHorizontal className="h-5 w-5 flex-shrink-0" />
          <span className="text-[10px] font-medium">Más</span>
          {activeInSecondary && !moreOpen && (
            <span className="absolute top-1.5 right-1/2 translate-x-3 w-1.5 h-1.5 bg-dm-gold rounded-full" />
          )}
          {(moreOpen || activeInSecondary) && (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-dm-gold rounded-t-full" />
          )}
        </button>
      </nav>
    </>
  );
}
