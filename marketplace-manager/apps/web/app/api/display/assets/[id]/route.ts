/**
 * GET /api/display/assets/[id]
 * Proxy autenticado de imágenes para el reproductor TV.
 *
 * El [id] es el slideId. El proxy:
 *   1. Autentica el dispositivo mediante la cookie "display-token" (SHA-256).
 *   2. Verifica que el dispositivo esté activo.
 *   3. Determina la presentación publicada del dispositivo (propia o global).
 *   4. Verifica que la diapositiva pertenece a esa presentación.
 *   5. Sirve el archivo usando el StorageDriver correcto (local o Spaces).
 *
 * Seguridad:
 *   - Sin cookie válida → 401.
 *   - Slide de otra presentación → 404 (no revela existencia).
 *   - Cache-Control: private (no almacenable en caché pública ni CDN).
 *   - X-Content-Type-Options: nosniff.
 *   - Sin SSRF: no se acepta ningún parámetro de ruta del cliente.
 *
 * Compatible con:
 *   - LocalDriver: lee el archivo de filesystem usando imageKey.
 *   - SpacesDriver: descarga de S3/Spaces usando GetObjectCommand.
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashToken, DISPLAY_COOKIE } from "@/lib/display-auth";
import { getDriverForProvider } from "@/lib/storage";
import { extname } from "path";

// ── MIME types permitidos — solo formatos de imagen seguros ──────────────────
// Se rechazan SVG, HTML y cualquier tipo no reconocido.
// La key proviene de la BD (no del cliente), pero aplicamos una capa adicional
// de defensa para garantizar que nunca se sirva contenido no-imagen.

const ALLOWED_MIME: Record<string, string> = {
  ".jpg":  "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png":  "image/png",
  ".webp": "image/webp",
};

function mimeFromKey(key: string): string | null {
  const ext = extname(key).toLowerCase();
  return ALLOWED_MIME[ext] ?? null;
}

// ── Handler ───────────────────────────────────────────────────────────────────

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // 1. Autenticar dispositivo por cookie
  const token = request.cookies.get(DISPLAY_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const tokenHash = hashToken(token);

  const device = await db.displayDevice.findFirst({
    where: { tokenHash, active: true },
    select: {
      id: true,
      presentation: {
        select: { id: true, publishedAt: true },
      },
    },
  });

  if (!device) {
    return NextResponse.json({ error: "Dispositivo no autorizado" }, { status: 401 });
  }

  // 2. Determinar la presentación publicada (igual que playlist)
  let presentationId: string | null = null;

  if (device.presentation?.publishedAt) {
    presentationId = device.presentation.id;
  } else {
    const globalPres = await db.presentation.findFirst({
      where: { publishedAt: { not: null } },
      orderBy: { publishedAt: "desc" },
      select: { id: true },
    });
    presentationId = globalPres?.id ?? null;
  }

  if (!presentationId) {
    return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  }

  // 3. Verificar que el slide pertenece a la presentación del dispositivo
  const { id: slideId } = await params;

  const slide = await db.slide.findFirst({
    where: { id: slideId, presentationId, active: true },
    select: {
      id: true,
      type: true,
      imageKey: true,
      imageProvider: true,
      product: {
        select: {
          images: {
            select: { key: true, provider: true },
            orderBy: [{ isCover: "desc" }, { order: "asc" }],
            take: 1,
          },
        },
      },
    },
  });

  if (!slide) {
    return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  }

  // 4. Resolver key e provider según el tipo de slide
  let key: string | null = null;
  let provider: string | null = null;

  if (slide.type === "image") {
    key = slide.imageKey ?? null;
    provider = slide.imageProvider ?? null;
  } else if (slide.type === "product" && slide.product) {
    const cover = slide.product.images[0];
    if (cover) {
      key = cover.key ?? null;
      provider = cover.provider ?? null;
    }
  }

  if (!key) {
    return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  }

  // 5. Leer el archivo mediante el StorageDriver adecuado
  try {
    const driver = getDriverForProvider(provider);
    const buffer = await driver.read(key);
    const contentType = mimeFromKey(key);

    if (!contentType) {
      // Tipo de archivo no permitido — no debería almacenarse, pero defensa en profundidad
      return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    }

    // Uint8Array es compatible con BodyInit en Node.js y Edge runtimes
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    console.error(
      "[display/assets] Error al leer imagen:",
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  }
}
