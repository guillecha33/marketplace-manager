/**
 * GET /api/mobile/images/[id]
 * Proxy autenticado para imágenes de productos con LocalDriver.
 * Para SpacesDriver, las URLs son públicas — la APK las carga directamente.
 * Este endpoint es necesario solo cuando provider="local".
 *
 * Autenticación: Bearer token (Authorization: Bearer {token})
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { extractBearerToken, hashToken } from "@/lib/mobile-auth";
import { getDriverForProvider } from "@/lib/storage";
import { extname } from "path";

const ALLOWED_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const tokenHash = hashToken(token);
  const device = await db.mobileDevice.findFirst({
    where: { tokenHash, revokedAt: null },
    select: { id: true },
  });
  if (!device) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const { id } = await params;

  const image = await db.productImage.findFirst({
    where: { id },
    select: { key: true, provider: true, url: true },
  });

  if (!image?.key) {
    return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  }

  // Para Spaces: la URL es pública, redirigir directamente
  if (image.provider === "spaces") {
    return NextResponse.redirect(image.url);
  }

  try {
    const driver = getDriverForProvider(image.provider ?? null);
    const buffer = await driver.read(image.key);
    const ext = extname(image.key).toLowerCase();
    const contentType = ALLOWED_MIME[ext] ?? null;

    if (!contentType) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    }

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
      "[mobile/images] Error:",
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  }
}
