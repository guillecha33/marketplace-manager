"use client";

/**
 * Reproductor TV — /display/player
 *
 * Características:
 * - Pantalla completa 16:9, sin controles visibles
 * - Ciclo automático de diapositivas con duración configurable por slide
 * - Actualización de playlist cada 60 segundos (sin interrumpir la presentación actual)
 * - Caché de imágenes: preload del próximo slide
 * - Recuperación automática si falla la red (reintenta silenciosamente)
 * - Transición fade suave entre slides
 * - No muestra: stock, disponibilidad, ni datos inventados
 */

import { useEffect, useState, useRef, useCallback } from "react";
import Image from "next/image";
import { Tv2, WifiOff } from "lucide-react";

interface SlideData {
  id: string;
  type: "product" | "image";
  durationMs: number;
  imageUrl: string | null;
  imageCaption: string | null;
  product: {
    id: string;
    title: string;
    price: number;
    salePrice: number | null;
    imageUrl: string | null;
  } | null;
}

const PLAYLIST_REFRESH_MS = 60_000;
const FADE_DURATION_MS = 600;

function formatPrice(n: number) {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: 0 })}`;
}

// ── Componente de diapositiva ──────────────────────────────────────────────────

function SlideView({ slide, visible }: { slide: SlideData; visible: boolean }) {
  const isProduct = slide.type === "product";
  const img = isProduct ? slide.product?.imageUrl : slide.imageUrl;
  const title = isProduct ? slide.product?.title : slide.imageCaption;
  const price = isProduct && slide.product
    ? slide.product.salePrice ?? slide.product.price
    : null;

  return (
    <div
      className="absolute inset-0 transition-opacity"
      style={{
        transitionDuration: `${FADE_DURATION_MS}ms`,
        opacity: visible ? 1 : 0,
      }}
    >
      {img ? (
        <Image
          src={img}
          alt={title ?? ""}
          fill
          className="object-contain"
          priority={visible}
          unoptimized
        />
      ) : (
        <div className="flex items-center justify-center h-full">
          <Tv2 className="h-24 w-24 text-white/10" />
        </div>
      )}

      {/* Overlay de texto para productos */}
      {isProduct && (title || price !== null) && (
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/85 to-transparent px-8 py-6">
          {title && (
            <p className="text-white text-2xl font-semibold leading-tight mb-1 drop-shadow">
              {title}
            </p>
          )}
          {price !== null && (
            <p className="text-yellow-300 text-3xl font-bold drop-shadow">
              {formatPrice(price)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Componente principal ───────────────────────────────────────────────────────

export default function DisplayPlayerPage() {
  const [playlist, setPlaylist] = useState<SlideData[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [offline, setOffline] = useState(false);
  const [notPaired, setNotPaired] = useState(false);
  const [empty, setEmpty] = useState(false);

  const playlistRef = useRef<SlideData[]>([]);
  const indexRef = useRef(0);
  const slideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Cargar playlist ──────────────────────────────────────────────────────────

  const fetchPlaylist = useCallback(async () => {
    try {
      const res = await fetch("/api/display/playlist", { cache: "no-store" });

      if (res.status === 401) {
        setNotPaired(true);
        return;
      }
      if (!res.ok) return;

      const data = await res.json();
      const slides: SlideData[] = data.slides ?? [];
      setOffline(false);
      setNotPaired(false);

      if (slides.length === 0) {
        setEmpty(true);
        return;
      }

      setEmpty(false);
      // Solo actualizar el playlist si cambió (evitar reset del índice innecesario)
      const changed =
        JSON.stringify(slides.map((s) => s.id)) !==
        JSON.stringify(playlistRef.current.map((s) => s.id));

      if (changed || playlistRef.current.length === 0) {
        playlistRef.current = slides;
        setPlaylist([...slides]);
        // No resetear el índice si el slide actual sigue estando
        const currentId = playlistRef.current[indexRef.current]?.id;
        const newIndex = slides.findIndex((s) => s.id === currentId);
        indexRef.current = newIndex >= 0 ? newIndex : 0;
        setCurrentIndex(indexRef.current);
      } else {
        // Actualizar datos (precios, etc.) sin cambiar el índice
        playlistRef.current = slides;
        setPlaylist([...slides]);
      }
    } catch {
      setOffline(true);
    }
  }, []);

  // ── Avanzar diapositiva ──────────────────────────────────────────────────────

  const scheduleNext = useCallback(() => {
    if (slideTimerRef.current) clearTimeout(slideTimerRef.current);
    const slides = playlistRef.current;
    if (slides.length === 0) return;

    const duration = slides[indexRef.current]?.durationMs ?? 10_000;
    slideTimerRef.current = setTimeout(() => {
      const next = (indexRef.current + 1) % slides.length;
      indexRef.current = next;
      setCurrentIndex(next);
      scheduleNext();
    }, duration);
  }, []);

  // ── Montaje ───────────────────────────────────────────────────────────────────

  useEffect(() => {
    fetchPlaylist().then(() => scheduleNext());

    refreshTimerRef.current = setInterval(() => {
      fetchPlaylist(); // actualización silenciosa — no interrumpe el timer actual
    }, PLAYLIST_REFRESH_MS);

    return () => {
      if (slideTimerRef.current) clearTimeout(slideTimerRef.current);
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    };
  }, [fetchPlaylist, scheduleNext]);

  // Reiniciar timer cuando el índice cambia (ej. tras actualización de playlist)
  useEffect(() => {
    scheduleNext();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlist]);

  // ── Pantalla completa al hacer clic ──────────────────────────────────────────

  const handleClick = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  // ── Estados especiales ────────────────────────────────────────────────────────

  if (notPaired) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center p-6">
        <Tv2 className="h-16 w-16 text-white/30" />
        <p className="text-white/60 text-lg">Dispositivo no vinculado</p>
        <a
          href="/display/setup"
          className="text-white underline text-sm hover:text-white/80"
        >
          Ir a vinculación
        </a>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center p-6">
        <Tv2 className="h-16 w-16 text-white/20 animate-pulse" />
        <p className="text-white/40">Esperando contenido…</p>
        <p className="text-white/20 text-xs">
          Publica una presentación desde el panel de administración
        </p>
      </div>
    );
  }

  return (
    <div
      className="relative w-screen h-screen bg-black overflow-hidden cursor-none"
      onClick={handleClick}
    >
      {/* Slides con fade */}
      {playlist.map((slide, i) => (
        <SlideView key={slide.id} slide={slide} visible={i === currentIndex} />
      ))}

      {/* Indicador de sin conexión (esquina, discreto) */}
      {offline && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/50 text-white/50 text-xs px-2 py-1 rounded">
          <WifiOff className="h-3 w-3" />
          Sin conexión
        </div>
      )}

      {/* Dots de posición (muy discretos) */}
      {playlist.length > 1 && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
          {playlist.map((_, i) => (
            <div
              key={i}
              className="w-1 h-1 rounded-full transition-all"
              style={{
                background:
                  i === currentIndex ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.15)",
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
