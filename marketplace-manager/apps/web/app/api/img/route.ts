/**
 * GET /api/img?url=https://www.disfracesmary.com/uploads/xxx.webp
 *
 * Proxy de imágenes para la extensión Chrome.
 * Solo permite URLs de dominios autorizados (disfracesmary.com).
 * No requiere autenticación — las imágenes ya son públicas en la tienda.
 */
import { NextRequest, NextResponse } from "next/server";

const ALLOWED_HOSTS = ["www.disfracesmary.com", "disfracesmary.com", "manager.disfracesmary.com"];

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "url parameter required" }, { status: 400 });
  }

  // Validate URL
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  // Only allow http/https
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return NextResponse.json({ error: "Invalid protocol" }, { status: 400 });
  }

  // Only allow authorized hosts (anti-SSRF)
  if (!ALLOWED_HOSTS.includes(parsed.hostname)) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
  }

  try {
    const response = await fetch(url, {
      headers: { "Accept": "image/*" },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return new NextResponse(null, { status: response.status });
    }

    const contentType = response.headers.get("content-type") || "image/jpeg";
    const buffer = await response.arrayBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
