import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const { nextUrl, auth: session } = req;

  // Permitir siempre: login, assets estáticos y rutas de NextAuth
  const isAuthRoute = nextUrl.pathname.startsWith("/api/auth");
  const isLoginPage = nextUrl.pathname === "/login";
  const isStaticAsset = /^\/(icon|logo|_next|offline\.html)/.test(nextUrl.pathname);

  if (isAuthRoute || isStaticAsset) return NextResponse.next();

  if (!session) {
    if (isLoginPage) return NextResponse.next();
    const loginUrl = new URL("/login", nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Ya autenticado — redirigir fuera de /login
  if (isLoginPage) return NextResponse.redirect(new URL("/", nextUrl.origin));

  return NextResponse.next();
});

export const config = {
  matcher: [
    /*
     * Aplica a todo excepto:
     * - _next/static, _next/image (assets de Next.js)
     * - favicon.ico
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
