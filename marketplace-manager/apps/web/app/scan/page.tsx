"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { Camera, Package, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { formatPrice } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

interface ProductResult {
  id: string;
  sku: string;
  title: string;
  price: number;
  costPrice: number | null;
  stock: number;
  status: string;
  images: { url: string }[];
  variants: { size: string | null; color: string | null; stock: number }[];
}

export default function ScanPage() {
  const [scanning, setScanning] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [product, setProduct] = useState<ProductResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    // Verificar si BarcodeDetector API está disponible
    setCameraSupported("BarcodeDetector" in window || "mediaDevices" in navigator);
    return () => stopCamera();
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  const lookupSku = useCallback(async (sku: string) => {
    if (!sku.trim()) return;
    setLoading(true);
    setProduct(null);
    try {
      const res = await fetch(`/api/products?search=${encodeURIComponent(sku.trim())}&limit=1`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      const products = Array.isArray(data) ? data : data.products ?? [];
      if (products.length > 0) {
        setProduct(products[0]);
      } else {
        toast({ title: "No encontrado", description: `No hay producto con SKU "${sku}"`, variant: "destructive" });
      }
    } catch {
      toast({ title: "Error", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, []);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setScanning(true);

      // Intentar usar BarcodeDetector API si está disponible
      if ("BarcodeDetector" in window) {
        // @ts-expect-error BarcodeDetector no está en los tipos de TS estándar
        const detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code"] });
        const scanLoop = async () => {
          if (!videoRef.current || !streamRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0) {
              const code = barcodes[0].rawValue;
              stopCamera();
              setManualCode(code);
              await lookupSku(code);
              return;
            }
          } catch { /* ignore detection errors */ }
          if (streamRef.current) requestAnimationFrame(scanLoop);
        };
        requestAnimationFrame(scanLoop);
      } else {
        toast({
          title: "Escaneo manual",
          description: "Tu navegador no soporta detección automática de códigos. Ingresa el código manualmente.",
        });
      }
    } catch {
      toast({ title: "No se pudo acceder a la cámara", variant: "destructive" });
    }
  };

  const cover = product?.images?.[0];

  return (
    <div className="page-padding max-w-screen-lg mx-auto">
      <PageHeader title="Escanear Producto" subtitle="Busca por SKU o código de barras" />

      {/* Camera / Manual input */}
      <div className="space-y-4 mb-6">
        <div className="flex gap-2">
          <Input
            placeholder="Ingresa SKU o código..."
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && lookupSku(manualCode)}
            className="flex-1"
          />
          <Button onClick={() => lookupSku(manualCode)} disabled={loading || !manualCode.trim()}>
            <Search className="h-4 w-4 mr-1" />
            {loading ? "..." : "Buscar"}
          </Button>
          {cameraSupported && (
            <Button variant="outline" onClick={scanning ? stopCamera : startCamera}>
              {scanning ? <X className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            </Button>
          )}
        </div>

        {scanning && (
          <div className="relative rounded-lg overflow-hidden bg-black aspect-video max-h-64">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-48 h-24 border-2 border-white/50 rounded-lg" />
            </div>
            <p className="absolute bottom-2 left-0 right-0 text-center text-white text-xs">
              Apunta al código de barras
            </p>
          </div>
        )}
      </div>

      {/* Product result */}
      {product ? (
        <Card>
          <CardContent className="p-4">
            <div className="flex gap-4">
              <div className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100 shrink-0">
                {cover ? (
                  <Image src={cover.url} alt={product.title} width={80} height={80} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Package className="h-8 w-8 text-gray-300" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <Link href={`/catalog/${product.id}`} className="text-base font-semibold text-dm-text hover:text-dm-gold">
                  {product.title}
                </Link>
                <p className="text-sm text-gray-500">SKU: {product.sku}</p>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-lg font-bold text-dm-gold">{formatPrice(product.price)}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    product.status === "ACTIVE" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"
                  }`}>
                    {product.status}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4 text-center">
              <div className="p-2 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500">Stock</p>
                <p className="text-lg font-bold">{product.stock}</p>
              </div>
              <div className="p-2 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500">Costo</p>
                <p className="text-lg font-bold">{product.costPrice ? formatPrice(product.costPrice) : "—"}</p>
              </div>
              <div className="p-2 bg-gray-50 rounded-lg">
                <p className="text-xs text-gray-500">Variantes</p>
                <p className="text-lg font-bold">{product.variants.length}</p>
              </div>
            </div>

            {product.variants.length > 0 && (
              <div className="mt-3">
                <p className="text-xs text-gray-500 mb-1">Tallas disponibles:</p>
                <div className="flex flex-wrap gap-1.5">
                  {product.variants.map((v, i) => (
                    <span key={i} className={`text-xs px-2 py-1 rounded ${v.stock > 0 ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
                      {v.size || v.color || "—"} ({v.stock})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 mt-4">
              <Link href={`/catalog/${product.id}`} className="flex-1">
                <Button variant="outline" className="w-full" size="sm">Ver producto</Button>
              </Link>
              <Link href={`/generator?productId=${product.id}`} className="flex-1">
                <Button className="w-full" size="sm">Generar contenido</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : !loading ? (
        <EmptyState icon={Camera} title="Escanea o busca un producto" description="Usa la cámara o ingresa un SKU" />
      ) : null}
    </div>
  );
}
