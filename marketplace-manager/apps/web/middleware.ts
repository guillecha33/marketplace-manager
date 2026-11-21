import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const { nextUrl, auth: session } = req;
  const { pathname } = nextUrl;

  // — Siempre permitir: NextAuth, assets estáticos y service worker —
  const isAuthRoute   = pathname.startsWith("/api/auth");
  const isStaticAsset = /^\/(icon|logo|_next|offline\.html|manifest\.webmanifest|sw\.js)/.test(pathname);

  if (isAuthRoute || isStaticAsset) return NextResponse.next();

  // — Endpoints de sincronización interna (autenticación propia por X-Sync-Key) —
  // El sync entre DM y Publicador usa clave compartida, no sesión de usuario.
  // Solo el subpath /api/sync/status requiere sesión de admin; el resto es interno.
  // Por ahora todos los /api/sync/* pasan al handler que verifica la clave.
  if (pathname.startsWith("/api/sync")) return NextResponse.next();

  // — Sin sesión —
  if (!session) {
    // Rutas de API → 401 JSON (no redirigir a /login)
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "No autenticado. Inicia sesión para continuar." },
        { status: 401 }
      );
    }

    // Página de login → permitir
    if (pathname === "/login") return NextResponse.next();

    // Resto de páginas → redirigir a /login
    const loginUrl = new URL("/login", nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // — Con sesión — redirigir fuera de /login —
  if (pathname === "/login") {
    return NextResponse.redirect(new URL("/", nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    /*
     * Aplica a todo excepto:
     * - _next/static, _next/image (assets de Next.js)
     * - favicon.ico
     */
    "/((?!_next/static|_next/image|favicon\\.ico).*)",
  ],
};
