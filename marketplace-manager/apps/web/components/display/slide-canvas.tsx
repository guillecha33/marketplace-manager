/**
 * SlideCanvas — Lienzo de diapositiva para pantalla 16:9
 *
 * Capas:
 *  1. FONDO: misma fotografía ampliada, desenfocada y oscurecida (object-fit: cover)
 *  2. IMAGEN: fotografía completa, sin recorte (object-fit: contain)
 *  3. BRANDING: logo de Disfraces Mary (esquina inferior, discreta)
 *
 * Modos:
 *  - "adapt"  (predeterminado): imagen completa + fondo adaptativo. Sin recorte.
 *  - "fill":  imagen rellena toda la pantalla (object-cover, puede recortar bordes).
 *
 * Las fotografías originales no se modifican ni se duplican.
 */

import Image from "next/image";

export type SlideMode = "adapt" | "fill";

interface SlideCanvasProps {
  /** URL de la fotografía principal */
  src: string;
  /** Texto alternativo */
  alt?: string;
  /** Modo de visualización (default: "adapt") */
  mode?: SlideMode;
  /** Texto de overlay (título del producto, caption, etc.) */
  caption?: string;
  /** Precio formateado para mostrar en overlay */
  price?: string | null;
  /** Prioridad de carga (true para el slide visible) */
  priority?: boolean;
}

export function SlideCanvas({
  src,
  alt = "",
  mode = "adapt",
  caption,
  price,
  priority = false,
}: SlideCanvasProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {/* ── CAPA 1: fondo adaptativo ─────────────────────────────────────────── */}
      {mode === "adapt" && (
        <div className="absolute inset-0">
          <Image
            src={src}
            alt=""
            fill
            aria-hidden="true"
            className="object-cover scale-110"
            style={{ filter: "blur(24px) brightness(0.35)" }}
            unoptimized
            priority={priority}
          />
        </div>
      )}

      {/* ── CAPA 2: imagen principal ─────────────────────────────────────────── */}
      <div className="absolute inset-0 flex items-center justify-center">
        <Image
          src={src}
          alt={alt}
          fill
          className={mode === "fill" ? "object-cover" : "object-contain"}
          unoptimized
          priority={priority}
        />
      </div>

      {/* ── CAPA 3: branding ─────────────────────────────────────────────────── */}
      <div
        className="absolute bottom-4 right-5 flex items-center gap-2 pointer-events-none"
        style={{ opacity: 0.45 }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-dm.png"
          alt="Disfraces Mary"
          className="h-7 w-auto object-contain"
          style={{ filter: "brightness(10)" }}
        />
        <span className="text-white text-xs font-semibold tracking-wide">
          Disfraces Mary
        </span>
      </div>

      {/* ── OVERLAY de texto (caption / precio) ──────────────────────────────── */}
      {(caption || price) && (
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/85 to-transparent px-4 sm:px-8 py-6 pb-14">
          {caption && (
            <p className="text-white text-2xl font-semibold leading-tight mb-1 drop-shadow">
              {caption}
            </p>
          )}
          {price && (
            <p className="text-yellow-300 text-3xl font-bold drop-shadow">
              {price}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
