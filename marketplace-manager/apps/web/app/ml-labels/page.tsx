"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Printer, Package, Download, AlertTriangle, CheckCircle, Wifi, WifiOff } from "lucide-react";

interface Stats {
  accountsConnected: number;
  ordersToday: number;
  labels: { total: number; downloaded: number };
  printJobs: { pending: number; printed: number; error: number };
  agentOnline: boolean;
}

export default function MlLabelsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/ml-labels/stats")
      .then((r) => (r.ok ? r.json() : null))
      .then(setStats)
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-6">ML Labels</h1>
        <p className="text-dm-muted">Cargando...</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Mercado Libre Labels</h1>
        <div className="flex items-center gap-2">
          {stats?.agentOnline ? (
            <span className="flex items-center gap-1 text-sm text-green-600">
              <Wifi className="h-4 w-4" /> Agente conectado
            </span>
          ) : (
            <span className="flex items-center gap-1 text-sm text-red-500">
              <WifiOff className="h-4 w-4" /> Agente desconectado
            </span>
          )}
        </div>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Cuentas conectadas"
          value={stats?.accountsConnected ?? 0}
          total={4}
          icon={<Package className="h-5 w-5" />}
          href="/ml-labels/accounts"
        />
        <StatCard
          label="Ventas hoy"
          value={stats?.ordersToday ?? 0}
          icon={<Package className="h-5 w-5" />}
          href="/ml-labels/orders"
        />
        <StatCard
          label="Etiquetas"
          value={stats?.labels.total ?? 0}
          icon={<Download className="h-5 w-5" />}
          href="/ml-labels/labels"
        />
        <StatCard
          label="Impresas"
          value={stats?.printJobs.printed ?? 0}
          icon={<Printer className="h-5 w-5" />}
          href="/ml-labels/print"
        />
      </div>

      {/* Alertas */}
      {(stats?.printJobs.pending ?? 0) > 0 && (
        <Link
          href="/ml-labels/print"
          className="flex items-center gap-2 p-3 mb-4 bg-amber-50 text-amber-800 rounded-lg border border-amber-200"
        >
          <AlertTriangle className="h-5 w-5" />
          <span className="font-medium">
            {stats!.printJobs.pending} trabajo(s) pendientes de impresión
          </span>
        </Link>
      )}

      {(stats?.printJobs.error ?? 0) > 0 && (
        <Link
          href="/ml-labels/print?status=error"
          className="flex items-center gap-2 p-3 mb-4 bg-red-50 text-red-800 rounded-lg border border-red-200"
        >
          <AlertTriangle className="h-5 w-5" />
          <span className="font-medium">
            {stats!.printJobs.error} trabajo(s) con error
          </span>
        </Link>
      )}

      {/* Accesos rápidos */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <QuickAction href="/ml-labels/accounts" label="Cuentas ML" icon={<Package className="h-6 w-6" />} />
        <QuickAction href="/ml-labels/orders" label="Ventas" icon={<Package className="h-6 w-6" />} />
        <QuickAction href="/ml-labels/labels" label="Etiquetas" icon={<Download className="h-6 w-6" />} />
        <QuickAction href="/ml-labels/print" label="Cola de impresión" icon={<Printer className="h-6 w-6" />} />
        <QuickAction href="/ml-labels/settings" label="Configuración" icon={<CheckCircle className="h-6 w-6" />} />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  total,
  icon,
  href,
}: {
  label: string;
  value: number;
  total?: number;
  icon: React.ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="p-4 bg-dm-surface rounded-lg border border-dm-border hover:border-dm-accent transition-colors"
    >
      <div className="flex items-center gap-2 mb-2 text-dm-muted">{icon} {label}</div>
      <div className="text-2xl font-bold">
        {value}
        {total !== undefined && <span className="text-sm font-normal text-dm-muted"> / {total}</span>}
      </div>
    </Link>
  );
}

function QuickAction({
  href,
  label,
  icon,
}: {
  href: string;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 p-4 bg-dm-surface rounded-lg border border-dm-border hover:border-dm-accent transition-colors"
    >
      <div className="text-dm-accent">{icon}</div>
      <span className="font-medium">{label}</span>
    </Link>
  );
}
