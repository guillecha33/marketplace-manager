"use client";

import { useEffect, useState, useRef } from "react";
import { Printer, Package, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface Product {
  id: string;
  sku: string;
  title: string;
  price: number;
  salePrice: number | null;
  stock: number;
}

export default function LabelsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [labelSize, setLabelSize] = useState<"small" | "medium">("medium");
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/products?limit=200")
      .then((r) => r.ok ? r.json() : { products: [] })
      .then((data) => {
        const list = Array.isArray(data) ? data : data.products ?? [];
        setProducts(list);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = products.filter(
    (p) =>
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.sku.toLowerCase().includes(search.toLowerCase())
  );

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((p) => p.id)));
    }
  };

  const handlePrint = () => {
    if (selected.size === 0) {
      toast({ title: "Selecciona productos", variant: "destructive" });
      return;
    }
    window.print();
  };

  const selectedProducts = products.filter((p) => selected.has(p.id));
  const isSmall = labelSize === "small";

  return (
    <div className="page-padding max-w-screen-xl mx-auto">
      <div className="print:hidden">
        <PageHeader title="Etiquetas" subtitle="Genera e imprime etiquetas de productos" />

        <div className="flex gap-3 mb-4 flex-wrap items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Buscar producto..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            <Button variant={labelSize === "small" ? "default" : "outline"} size="sm" onClick={() => setLabelSize("small")}>
              Pequeña
            </Button>
            <Button variant={labelSize === "medium" ? "default" : "outline"} size="sm" onClick={() => setLabelSize("medium")}>
              Mediana
            </Button>
          </div>
          <Button variant="outline" size="sm" onClick={selectAll}>
            {selected.size === filtered.length ? "Deseleccionar" : "Seleccionar"} todos
          </Button>
          <Button onClick={handlePrint} disabled={selected.size === 0}>
            <Printer className="h-4 w-4 mr-1.5" />
            Imprimir ({selected.size})
          </Button>
        </div>

        {loading ? (
          <p className="text-center text-sm text-gray-400 py-8">Cargando...</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Package} title="Sin productos" />
        ) : (
          <div className="space-y-1">
            {filtered.map((p) => (
              <label
                key={p.id}
                className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 cursor-pointer"
              >
                <Checkbox
                  checked={selected.has(p.id)}
                  onCheckedChange={() => toggleSelect(p.id)}
                />
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium truncate block">{p.title}</span>
                  <span className="text-xs text-gray-500">{p.sku} · {formatPrice(p.price)} · Stock: {p.stock}</span>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Print area */}
      <div ref={printRef} className="hidden print:block">
        <style>{`
          @media print {
            @page { margin: 5mm; }
            body { margin: 0; }
            .print\\:hidden { display: none !important; }
            .print\\:block { display: block !important; }
          }
        `}</style>
        <div className={`flex flex-wrap gap-1 ${isSmall ? "" : "gap-2"}`}>
          {selectedProducts.map((p) => (
            <div
              key={p.id}
              className={`border border-black ${isSmall ? "w-[45mm] p-1" : "w-[60mm] p-2"} break-inside-avoid`}
              style={{ pageBreakInside: "avoid" }}
            >
              <p className={`font-bold ${isSmall ? "text-[8px] leading-tight" : "text-[10px] leading-snug"} truncate`}>
                {p.title}
              </p>
              <div className="flex items-end justify-between mt-0.5">
                <div>
                  <p className={`font-mono font-bold ${isSmall ? "text-[7px]" : "text-[9px]"}`}>{p.sku}</p>
                  <p className={`font-bold ${isSmall ? "text-[12px]" : "text-[16px]"}`}>
                    ${(p.salePrice ?? p.price).toFixed(0)}
                  </p>
                  {p.salePrice && (
                    <p className={`line-through text-gray-500 ${isSmall ? "text-[7px]" : "text-[9px]"}`}>
                      ${p.price.toFixed(0)}
                    </p>
                  )}
                </div>
                {/* QR placeholder - uses a simple barcode-like display */}
                <div className={`flex flex-col items-center ${isSmall ? "gap-0" : "gap-0.5"}`}>
                  <div className={`bg-black ${isSmall ? "w-[12mm] h-[12mm]" : "w-[16mm] h-[16mm]"} flex items-center justify-center`}>
                    <span className="text-white text-[6px] font-mono text-center leading-none break-all">{p.sku}</span>
                  </div>
                </div>
              </div>
              <p className={`text-center ${isSmall ? "text-[6px]" : "text-[7px]"} text-gray-600 mt-0.5`}>
                Disfraces Mary
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
