"use client";

import Link from "next/link";
import {
  Plus,
  Send,
  Wand2,
  BarChart3,
  ScanBarcode,
  MessageSquare,
  Package,
  ListOrdered,
  ArrowRight,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";

const ACTIONS = [
  { href: "/catalog/quick-add", icon: Plus, label: "Agregar producto", desc: "Registro rápido desde móvil", color: "bg-dm-gold/10 text-dm-gold" },
  { href: "/scan", icon: ScanBarcode, label: "Escanear producto", desc: "Buscar por código de barras", color: "bg-blue-100 text-blue-600" },
  { href: "/generator", icon: Wand2, label: "Generar contenido", desc: "Títulos y descripciones con IA", color: "bg-purple-100 text-purple-600" },
  { href: "/publisher", icon: Send, label: "Preparar publicación", desc: "FB, MercadoLibre, Web", color: "bg-green-100 text-green-600" },
  { href: "/publish-queue", icon: ListOrdered, label: "Cola de publicaciones", desc: "Gestionar cola", color: "bg-orange-100 text-orange-600" },
  { href: "/inventory", icon: BarChart3, label: "Inventario", desc: "Existencias y movimientos", color: "bg-cyan-100 text-cyan-600" },
  { href: "/assistant", icon: MessageSquare, label: "Asistente IA", desc: "Consultar datos del negocio", color: "bg-indigo-100 text-indigo-600" },
  { href: "/catalog", icon: Package, label: "Catálogo completo", desc: "Todos los productos", color: "bg-gray-100 text-gray-600" },
];

export default function QuickActionsPage() {
  return (
    <div className="page-padding max-w-screen-sm mx-auto">
      <PageHeader title="Acciones rápidas" subtitle="Accede a las funciones más usadas" />

      <div className="grid grid-cols-1 gap-3">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              className="flex items-center gap-4 p-4 rounded-xl border border-dm-border bg-dm-surface active:bg-dm-surface-2 transition-colors"
            >
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${action.color}`}>
                <Icon className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-dm-text">{action.label}</p>
                <p className="text-xs text-dm-text-muted">{action.desc}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-dm-border-strong shrink-0" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
