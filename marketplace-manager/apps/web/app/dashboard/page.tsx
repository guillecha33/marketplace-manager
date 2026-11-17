"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Package, Send, Wand2, BarChart3, Plus, Smartphone, ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { formatPrice } from "@/lib/utils";

interface Stats {
  total: number;
  active: number;
  draft: number;
  totalStock: number;
}

interface Product {
  id: string;
  title: string;
  status: string;
  price: number;
  images: { url: string; isCover: boolean }[];
}

function StatCard({
  label,
  value,
  icon: Icon,
  href,
}: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  href: string;
}) {
  return (
    <Link href={href}>
      <div className="card-base p-5 hover:shadow-dm-md transition-shadow flex items-center gap-4 group">
        <div className="w-10 h-10 rounded-lg bg-dm-surface-2 flex items-center justify-center flex-shrink-0">
          <Icon className="h-5 w-5 text-dm-gold" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold text-dm-text">{value}</p>
          <p className="text-sm text-dm-text-muted">{label}</p>
        </div>
        <ArrowRight className="h-4 w-4 text-dm-border-strong ml-auto group-hover:text-dm-gold transition-colors" />
      </div>
    </Link>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<Product[]>([]);

  useEffect(() => {
    fetch("/api/products?limit=5")
      .then((r) => r.json())
      .then((products: Product[]) => {
        setRecent(products.slice(0, 5));
        setStats({
          total: products.length,
          active: products.filter((p) => p.status === "ACTIVE").length,
          draft: products.filter((p) => p.status === "DRAFT").length,
          totalStock: 0,
        });
      })
      .catch(() => {});
  }, []);

  return (
    <div className="page-padding max-w-screen-lg mx-auto space-y-6">
      <PageHeader
        title="Inicio"
        subtitle="Resumen del catálogo"
        actions={
          <Link
            href="/catalog/quick-add"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-dm-gold hover:bg-dm-gold-dark text-white shadow-dm-sm transition-colors"
          >
            <Plus className="h-4 w-4" />
            Registrar producto
          </Link>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Productos" value={stats?.total ?? "—"} icon={Package} href="/catalog" />
        <StatCard label="Activos" value={stats?.active ?? "—"} icon={Send} href="/catalog?status=ACTIVE" />
        <StatCard label="Borradores" value={stats?.draft ?? "—"} icon={Wand2} href="/catalog?status=DRAFT" />
        <StatCard label="Inventario" value="Ver" icon={BarChart3} href="/inventory" />
      </div>

      {/* Accesos rápidos */}
      <div>
        <h2 className="text-sm font-medium text-dm-text-muted uppercase tracking-wider mb-3">
          Accesos rápidos
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link href="/catalog/quick-add" className="card-base p-4 flex items-center gap-3 hover:shadow-dm-md transition-shadow group">
            <div className="w-9 h-9 rounded-lg bg-dm-gold/10 flex items-center justify-center">
              <Smartphone className="h-4 w-4 text-dm-gold" />
            </div>
            <div>
              <p className="text-sm font-medium text-dm-text">Registrar producto</p>
              <p className="text-xs text-dm-text-muted">Flujo rápido desde móvil</p>
            </div>
            <ArrowRight className="h-4 w-4 text-dm-border-strong ml-auto group-hover:text-dm-gold transition-colors" />
          </Link>
          <Link href="/generator" className="card-base p-4 flex items-center gap-3 hover:shadow-dm-md transition-shadow group">
            <div className="w-9 h-9 rounded-lg bg-dm-gold/10 flex items-center justify-center">
              <Wand2 className="h-4 w-4 text-dm-gold" />
            </div>
            <div>
              <p className="text-sm font-medium text-dm-text">Generar contenido</p>
              <p className="text-xs text-dm-text-muted">Descripciones con IA</p>
            </div>
            <ArrowRight className="h-4 w-4 text-dm-border-strong ml-auto group-hover:text-dm-gold transition-colors" />
          </Link>
          <Link href="/publisher" className="card-base p-4 flex items-center gap-3 hover:shadow-dm-md transition-shadow group">
            <div className="w-9 h-9 rounded-lg bg-dm-gold/10 flex items-center justify-center">
              <Send className="h-4 w-4 text-dm-gold" />
            </div>
            <div>
              <p className="text-sm font-medium text-dm-text">Preparar publicación</p>
              <p className="text-xs text-dm-text-muted">Facebook Marketplace</p>
            </div>
            <ArrowRight className="h-4 w-4 text-dm-border-strong ml-auto group-hover:text-dm-gold transition-colors" />
          </Link>
          <Link href="/inventory" className="card-base p-4 flex items-center gap-3 hover:shadow-dm-md transition-shadow group">
            <div className="w-9 h-9 rounded-lg bg-dm-gold/10 flex items-center justify-center">
              <BarChart3 className="h-4 w-4 text-dm-gold" />
            </div>
            <div>
              <p className="text-sm font-medium text-dm-text">Ver inventario</p>
              <p className="text-xs text-dm-text-muted">Existencias por talla</p>
            </div>
            <ArrowRight className="h-4 w-4 text-dm-border-strong ml-auto group-hover:text-dm-gold transition-colors" />
          </Link>
        </div>
      </div>

      {/* Productos recientes */}
      {recent.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium text-dm-text-muted uppercase tracking-wider">
              Registrados recientemente
            </h2>
            <Link href="/catalog" className="text-xs text-dm-gold hover:text-dm-gold-dark font-medium">
              Ver todos
            </Link>
          </div>
          <div className="card-base divide-y divide-dm-border overflow-hidden">
            {recent.map((p) => (
              <Link key={p.id} href={`/catalog/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-dm-bg transition-colors">
                <div className="w-10 h-10 rounded-lg bg-dm-bg flex-shrink-0 overflow-hidden">
                  {p.images.find((i) => i.isCover) ? (
                    <img
                      src={p.images.find((i) => i.isCover)!.url}
                      alt={p.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Package className="h-4 w-4 text-dm-border-strong" />
                    </div>
                  )}
                </div>
                <p className="flex-1 text-sm font-medium text-dm-text truncate">{p.title}</p>
                <span className="text-sm font-semibold text-dm-text flex-shrink-0">
                  {p.price > 0 ? formatPrice(p.price) : <span className="text-dm-text-muted text-xs">Sin precio</span>}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
