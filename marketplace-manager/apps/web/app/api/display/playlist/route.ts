/**
 * GET /api/display/playlist
 * Devuelve la presentación publicada asignada al dispositivo autenticado.
 *
 * Autenticación: cookie HttpOnly "display-token"
 *   1. Se lee el token de la cookie.
 *   2. Se calcula SHA-256(token).
 *   3. Se busca DisplayDevice con tokenHash == SHA-256(token) y active == true.
 *   4. Si se encuentra, se actualiza lastSeenAt (cada 60s máximo — sin spam de escrituras).
 *   5. Se devuelve la presentación asignada al dispositivo (o la global si tiene publishedAt).
 *
 * Versionado de URLs de imagen (?v=):
 *   Ambos tipos de slide usan el mismo esquema:
 *     v = SHA-256("{provider}:{key}") — 64 caracteres hex.
 *
 *   - Slide tipo "image":   provider = Slide.imageProvider, key = Slide.imageKey.
 *   - Slide tipo "product": provider = ProductImage.provider, key = ProductImage.key
 *                           (imagen principal del producto, orderBy isCover desc, order asc).
 *
 *   Propiedades:
 *   - Misma imagen (mismo provider + key) → mismo hash → misma URL → caché válida.
 *   - Imagen reemplazada (nueva subida) → nuevo key → hash diferente → nueva URL.
 *   - No depende de timestamps: sin colisiones por resolución de milisegundos.
 *   - SHA-256 completo (256 bits): probabilidad de colisión negligible.
 *
 * Invalidación de caché:
 *   - Ambos tipos: subir la imagen nuevamente genera un key nuevo → nueva URL automáticamente.
 *   - Invalidar sin re-subir: NO es posible automáticamente.
 *     Requiere una versión explícita del recurso (mecanismo no implementado actualmente).
 *     Modificar campos del Slide (caption, duration) o del Product (nombre, precio)
 *     NO cambia imageKey/provider → NO invalida la caché.
 *
 * Caché y revocación:
 *   - Cache-Control: private, max-age=3600 en el proxy.
 *   - Revocar un dispositivo impide nuevas solicitudes autorizadas al servidor.
 *   - No elimina imágenes ya descargadas y conservadas en caché local del navegador.
 *
 * No expone: tokens, hashes, rutas administrativas, keys de almacenamiento.
 * Solo devuelve lo necesario para reproducir: slides con url, título y precio.
 */

import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashToken, DISPLAY_COOKIE } from "@/lib/display-auth";

// Intervalo mínimo entre actualizaciones de lastSeenAt para no saturar BD
const LAST_SEEN_UPDATE_INTERVAL_MS = 60_000;

/**
 * Versión determinista derivada del provider y la clave de almacenamiento.
 * SHA-256("{provider}:{key}") — 64 caracteres hex.
 *
 * Mismo provider + key → mismo hash (caché válida).
 * Key nuevo (imagen reemplazada = nueva subida) → hash diferente (cache-bust).
 * No depende del reloj: sin posibilidad de colisión por coincidencia de milisegundos.
 */
function versionFromImageMeta(provider: string | null, key: string | null): string {
  if (!provider || !key) return "0";
  return createHash("sha256").update(`${provider}:${key}`).digest("hex");
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(DISPLAY_COOKIE)?.value;

  if (!token) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const tokenHash = hashToken(token);

  const device = await db.displayDevice.findFirst({
    where: { tokenHash, active: true },
    include: {
      presentation: {
        include: {
          slides: {
            where: { active: true },
            orderBy: { order: "asc" },
            include: {
              product: {
                select: {
                  id: true,
                  title: true,
                  price: true,
                  salePrice: true,
                  images: {
                    // key + provider: fuente del versionado para slides de producto
                    select: { url: true, isCover: true, key: true, provider: true },
                    orderBy: [{ isCover: "desc" }, { order: "asc" }],
                    take: 1,
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!device) {
    return NextResponse.json({ error: "Dispositivo no autorizado" }, { status: 401 });
  }

  // Actualizar lastSeenAt sin saturar BD (máximo una escritura por minuto)
  const shouldUpdate =
    !device.lastSeenAt ||
    Date.now() - device.lastSeenAt.getTime() > LAST_SEEN_UPDATE_INTERVAL_MS;

  if (shouldUpdate) {
    // Sin await — no bloquear la respuesta
    db.displayDevice
      .update({ where: { id: device.id }, data: { lastSeenAt: new Date() } })
      .catch(() => {});
  }

  // Si el dispositivo tiene presentación asignada con publishedAt, devolverla.
  // Si no, buscar la presentación global publicada.
  let presentation = device.presentation?.publishedAt ? device.presentation : null;

  if (!presentation) {
    // Buscar todas las presentaciones publicadas y filtrar por horario
    const allPublished = await db.presentation.findMany({
      where: { publishedAt: { not: null } },
      orderBy: [{ priority: "desc" }, { publishedAt: "desc" }],
      select: { id: true, startTime: true, endTime: true, activeDays: true, priority: true },
    });

    const now = new Date();
    const currentHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const currentDay = String(now.getDay()); // 0=dom, 1=lun, ...

    // Encontrar la mejor presentación según horario
    let bestId: string | null = null;
    for (const p of allPublished) {
      const dayOk = !p.activeDays || p.activeDays.split(",").includes(currentDay);
      const timeOk = (!p.startTime || currentHHMM >= p.startTime) && (!p.endTime || currentHHMM <= p.endTime);
      if (dayOk && timeOk) { bestId = p.id; break; }
    }
    // Fallback: primera publicada sin restricciones de horario
    if (!bestId) bestId = allPublished.find((p) => !p.startTime && !p.endTime && !p.activeDays)?.id ?? allPublished[0]?.id ?? null;

    presentation = bestId ? await db.presentation.findFirst({
      where: { id: bestId },
      include: {
        slides: {
          where: { active: true },
          orderBy: { order: "asc" },
          include: {
            product: {
              select: {
                id: true,
                title: true,
                price: true,
                salePrice: true,
                images: {
                  select: { url: true, isCover: true, key: true, provider: true },
                  orderBy: [{ isCover: "desc" }, { order: "asc" }],
                  take: 1,
                },
              },
            },
          },
        },
      },
    }) : null;
  }

  if (!presentation) {
    return NextResponse.json({ slides: [], publishedAt: null });
  }

  // Proyección mínima: solo lo que el reproductor necesita.
  // Las URLs de imagen se sirven a través del proxy autenticado
  // /api/display/assets/{slideId}?v={SHA-256(provider:key)} — sin exponer keys ni /uploads/*.
  const slides = presentation.slides.map((s) => {
    // Versión para slides de imagen: SHA-256(imageProvider:imageKey)
    const vImage = versionFromImageMeta(s.imageProvider, s.imageKey);

    // Versión para slides de producto: SHA-256(cover.provider:cover.key)
    const coverImage = s.product?.images[0];
    const vProduct = versionFromImageMeta(
      coverImage?.provider ?? null,
      coverImage?.key ?? null
    );

    return {
      id: s.id,
      type: s.type,
      order: s.order,
      durationMs: s.durationMs,
      imageUrl: s.imageUrl != null ? `/api/display/assets/${s.id}?v=${vImage}` : null,
      imageCaption: s.imageCaption,
      product: s.product
        ? {
            id: s.product.id,
            title: s.product.title,
            price: s.product.price,
            salePrice: s.product.salePrice,
            imageUrl: coverImage ? `/api/display/assets/${s.id}?v=${vProduct}` : null,
          }
        : null,
    };
  });

  return NextResponse.json({
    presentationId: presentation.id,
    publishedAt: presentation.publishedAt,
    slides,
  });
}
