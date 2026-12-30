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
  QrCode,
  Tag,
  ShoppingCart,
  UserRound as UsersIcon,
  Smartphone,
  LogOut,
  UserRound,
  Megaphone,
  Wallet,
  RefreshCw,
  ListOrdered,
  Building2,
  ClipboardList,
  ScanBarcode,
  MessageSquare,
  RotateCcw,
  Tags,
  Printer,
} from "lucide-react";
import { signOut } from "next-auth/react";
import { cn } from "@/lib/utils";
import { NotificationBell } from "./notification-bell";
import { GlobalSearch } from "./global-search";

const BASE_NAV_ITEMS = [
  { href: "/dashboard", label: "Inicio",     icon: Home },
  { href: "/catalog",   label: "Catálogo",   icon: ShoppingBag },
  { href: "/generator", label: "Generador",  icon: Wand2 },
  { href: "/publisher", label: "Preparador", icon: Send },
  { href: "/publish-queue", label: "Cola", icon: ListOrdered },
  { href: "/groups",    label: "Grupos",     icon: Users },
  { href: "/inventory", label: "Inventario", icon: BarChart3 },
  { href: "/scan", label: "Escáner", icon: ScanBarcode },
  { href: "/assistant", label: "Asistente", icon: MessageSquare },
];

const SHOWCASE_NAV_ITEM = { href: "/showcase", label: "TV", icon: Tv2 };
const QR_NAV_ITEM = { href: "/qr", label: "Códigos QR", icon: QrCode };
const PROMOTIONS_NAV_ITEM = { href: "/promotions", label: "Promociones", icon: Tag };
const ORDERS_NAV_ITEM = { href: "/orders", label: "Pedidos", icon: ShoppingCart };
const CUSTOMERS_NAV_ITEM = { href: "/customers", label: "Clientes", icon: UsersIcon };
const CAMPAIGNS_NAV_ITEM = { href: "/campaigns", label: "Campanas", icon: Megaphone };
const EXPENSES_NAV_ITEM = { href: "/expenses", label: "Gastos", icon: Wallet };
const REPORTS_NAV_ITEM = { href: "/reports", label: "Reportes", icon: BarChart3 };
const RETURNS_NAV_ITEM = { href: "/returns", label: "Devoluciones", icon: RotateCcw };
const LABELS_NAV_ITEM = { href: "/labels", label: "Etiquetas", icon: Tags };
const SUPPLIERS_NAV_ITEM = { href: "/suppliers", label: "Proveedores", icon: Building2 };
const PURCHASE_ORDERS_NAV_ITEM = { href: "/purchase-orders", label: "Compras", icon: ClipboardList };

const ML_LABELS_NAV_ITEM = { href: "/ml-labels", label: "ML Labels", icon: Printer };

const ADMIN_ONLY_NAV_ITEMS = [
  { href: "/sync",                label: "Sincronización",       icon: RefreshCw },
  { href: "/admin/sync-monitor",  label: "Monitor sync",         icon: RefreshCw },
  { href: "/admin/mobile",        label: "Dispositivos móviles", icon: Smartphone },
  { href: "/admin/users",         label: "Usuarios",             icon: Users },
];

interface SidebarProps {
  role?: string;
  userName?: string;
  userEmail?: string;
}

export function Sidebar({ role, userName, userEmail }: SidebarProps) {
  const pathname = usePathname();
  const isAdmin = role === "ADMIN";
  const canShowcase = isAdmin || role === "CATALOG_MANAGER";

  const navItems = [
    ...BASE_NAV_ITEMS,
    ...(canShowcase ? [SHOWCASE_NAV_ITEM] : []),
    ...(canShowcase ? [QR_NAV_ITEM] : []),
    ...(canShowcase ? [PROMOTIONS_NAV_ITEM] : []),
    ...(canShowcase ? [ORDERS_NAV_ITEM] : []),
    ...(canShowcase ? [CUSTOMERS_NAV_ITEM] : []),
    ...(canShowcase ? [CAMPAIGNS_NAV_ITEM] : []),
    ...(canShowcase ? [EXPENSES_NAV_ITEM] : []),
    ...(canShowcase ? [SUPPLIERS_NAV_ITEM] : []),
    ...(canShowcase ? [PURCHASE_ORDERS_NAV_ITEM] : []),
    ...(canShowcase ? [RETURNS_NAV_ITEM] : []),
    ...(canShowcase ? [LABELS_NAV_ITEM] : []),
    ...(canShowcase ? [REPORTS_NAV_ITEM] : []),
    ...(canShowcase ? [ML_LABELS_NAV_ITEM] : []),
    ...(isAdmin ? ADMIN_ONLY_NAV_ITEMS : []),
  ];

  return (
    <aside className="w-60 bg-dm-surface border-r border-dm-border flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-dm-border flex items-center gap-3">
        <NotificationBell />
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
      {/* Búsqueda global */}
      <div className="px-3 py-2 border-b border-dm-border">
        <GlobalSearch />
      </div>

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

      {/* Footer — usuario */}
      <div className="px-4 py-3 border-t border-dm-border">
        {/* Info de cuenta */}
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-full bg-dm-surface-2 flex items-center justify-center flex-shrink-0">
            <UserRound className="h-4 w-4 text-dm-text-muted" />
          </div>
          <div className="min-w-0">
            {userName && (
              <p className="text-xs font-medium text-dm-text truncate">{userName}</p>
            )}
            {userEmail && (
              <p className="text-[10px] text-dm-text-muted truncate">{userEmail}</p>
            )}
          </div>
        </div>
        {/* Acciones */}
        <div className="flex flex-col gap-1">
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-xs text-dm-text-muted hover:bg-dm-bg hover:text-dm-text transition-colors text-left"
          >
            <UserRound className="h-3.5 w-3.5 flex-shrink-0" />
            Cambiar cuenta
          </button>
          <button
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-xs text-red-500 hover:bg-red-50 hover:text-red-600 transition-colors text-left"
          >
            <LogOut className="h-3.5 w-3.5 flex-shrink-0" />
            Cerrar sesión
          </button>
        </div>
      </div>
    </aside>
  );
}
