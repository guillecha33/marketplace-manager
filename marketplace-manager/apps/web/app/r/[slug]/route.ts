/**
 * GET /r/[slug] → Redireccionador público de enlaces cortos
 *
 * Ruta PÚBLICA — no requiere autenticación.
 * 1. Busca el enlace por slug
 * 2. Valida que esté activo y no expirado
 * 3. Registra el click de forma asíncrona (fire-and-forget)
 * 4. Redirige 302 al destino
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

/** Detecta tipo de dispositivo a partir del User-Agent */
function detectDevice(ua: string): string {
  const lower = ua.toLowerCase();
  if (/bot|crawl|spider|slurp|ia_archiver/i.test(lower)) return "bot";
  if (/tablet|ipad|playbook|silk/i.test(lower)) return "tablet";
  if (/mobile|iphone|ipod|android.*mobile|opera\s?mini|iemobile/i.test(lower)) return "mobile";
  return "desktop";
}

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { slug } = await context.params;
  const baseUrl = request.nextUrl.origin;

  try {
    const link = await db.shortLink.findUnique({
      where: { slug },
      select: { id: true, destination: true, active: true, expiresAt: true },
    });

    // No encontrado
    if (!link) {
      return NextResponse.redirect(new URL("/?ref=not-found", baseUrl), 302);
    }

    // Inactivo
    if (!link.active) {
      return NextResponse.redirect(new URL("/?ref=inactive", baseUrl), 302);
    }

    // Expirado
    if (link.expiresAt && link.expiresAt < new Date()) {
      return NextResponse.redirect(new URL("/?ref=expired", baseUrl), 302);
    }

    // Validar destino (prevenir javascript: o data:)
    let destUrl: URL;
    try {
      destUrl = new URL(link.destination);
    } catch {
      return NextResponse.redirect(new URL("/?ref=invalid", baseUrl), 302);
    }

    if (!["http:", "https:"].includes(destUrl.protocol)) {
      return NextResponse.redirect(new URL("/?ref=invalid", baseUrl), 302);
    }

    // Registrar click — fire and forget (no bloquea la redirección)
    const userAgent = request.headers.get("user-agent") ?? "";
    const referer = request.headers.get("referer") ?? null;
    const device = detectDevice(userAgent);

    void (async () => {
      try {
        await Promise.all([
          db.shortLink.update({
            where: { id: link.id },
            data: { clicks: { increment: 1 } },
          }),
          db.linkClick.create({
            data: {
              linkId: link.id,
              referer,
              userAgent: userAgent.slice(0, 500),
              device,
            },
          }),
        ]);
      } catch (err) {
        console.error("Error registrando click:", err instanceof Error ? err.message : String(err));
      }
    })();

    return NextResponse.redirect(destUrl.toString(), 302);
  } catch (error) {
    console.error("Error en redirect:", error instanceof Error ? error.message : String(error));
    return NextResponse.redirect(new URL("/", baseUrl), 302);
  }
}
