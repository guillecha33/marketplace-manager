"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Search, Package, User, ShoppingCart, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/utils";

interface SearchResults {
  products: { id: string; title: string; sku: string; price: number; stock: number; status: string; images: { url: string }[] }[];
  customers: { id: string; name: string; phone: string; email: string }[];
  orders: { id: string; orderNumber: string; total: number; status: string; customer: { name: string } | null }[];
}

export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleSearch = (value: string) => {
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (value.length < 2) { setResults(null); setOpen(false); return; }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(value)}`);
        if (res.ok) {
          const data = await res.json();
          setResults(data);
          setOpen(true);
        }
      } catch { /* ignore */ }
      setLoading(false);
    }, 300);
  };

  const totalResults = results ? results.products.length + results.customers.length + results.orders.length : 0;

  return (
    <div ref={ref} className="relative w-full max-w-sm">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-dm-text-muted" />
        <Input
          placeholder="Buscar productos, clientes, pedidos..."
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => results && setOpen(true)}
          className="pl-9 pr-8 h-9 text-sm"
        />
        {query && (
          <button onClick={() => { setQuery(""); setResults(null); setOpen(false); }} className="absolute right-2 top-2 text-dm-text-muted hover:text-dm-text">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && results && (
        <div className="absolute top-full mt-1 w-full bg-dm-surface border border-dm-border rounded-xl shadow-lg z-50 max-h-80 overflow-y-auto">
          {loading && <p className="text-xs text-dm-text-muted text-center py-3">Buscando...</p>}
          {!loading && totalResults === 0 && (
            <p className="text-xs text-dm-text-muted text-center py-3">Sin resultados para &quot;{query}&quot;</p>
          )}

          {results.products.length > 0 && (
            <div className="p-2">
              <p className="text-[10px] font-medium text-dm-text-muted uppercase px-2 mb-1">Productos</p>
              {results.products.map((p) => (
                <Link
                  key={p.id}
                  href={`/catalog/${p.id}`}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-dm-bg"
                >
                  <Package className="h-3.5 w-3.5 text-dm-text-muted shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">{p.title}</p>
                    <p className="text-xs text-dm-text-muted">{p.sku} · {formatPrice(p.price)} · Stock: {p.stock}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {results.customers.length > 0 && (
            <div className="p-2 border-t border-dm-border">
              <p className="text-[10px] font-medium text-dm-text-muted uppercase px-2 mb-1">Clientes</p>
              {results.customers.map((c) => (
                <Link
                  key={c.id}
                  href={`/customers`}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-dm-bg"
                >
                  <User className="h-3.5 w-3.5 text-dm-text-muted shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">{c.name}</p>
                    <p className="text-xs text-dm-text-muted">{c.phone || c.email || "Sin contacto"}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {results.orders.length > 0 && (
            <div className="p-2 border-t border-dm-border">
              <p className="text-[10px] font-medium text-dm-text-muted uppercase px-2 mb-1">Pedidos</p>
              {results.orders.map((o) => (
                <Link
                  key={o.id}
                  href={`/orders`}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-dm-bg"
                >
                  <ShoppingCart className="h-3.5 w-3.5 text-dm-text-muted shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{o.orderNumber}</p>
                    <p className="text-xs text-dm-text-muted">{o.customer?.name ?? "Sin cliente"} · {formatPrice(o.total)} · {o.status}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
