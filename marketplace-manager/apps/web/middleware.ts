/**
 * Middleware de autenticación y autorización — Publicador de Ventas.
 *
 * Política: DENY BY DEFAULT
 * - Sin sesión → 401 JSON (API) o redirect a /login (páginas)
 * - Con sesión pero sin rol suficiente → 403 JSON
 * - Por defecto todos los endpoints requieren rol ADMIN
 *
 * Excepciones explícitas (allowlist):
 * - /api/auth/*         → público (manejado por NextAuth)
 * - /api/sync/*         → autenticación propia por X-Sync-Key (ver sync-key.ts)
 * - /login              → público
 * - Assets estáticos    → público
 *
 * Cuando se agreguen nuevos roles (SELLER, VIEWER, INVENTORY), agregar aquí
 * las rutas que ese rol puede acceder, con sus métodos HTTP específicos.
 */
/**
 * IMPORTANTE: se importa NextAuth con authConfig (sin bcryptjs)
 * para mantener compatibilidad con Edge Runtime del middleware.
 * bcryptjs solo se carga en lib/auth.ts (Node.js runtime, route handlers).
 */
import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const { auth } = NextAuth(authConfig);

// ─── Tipos ────────────────────────────────────────────────────────────────────

type Role = "ADMIN" | "SELLER" | "VIEWER" | "INVENTORY";

interface RoutePermission {
  /** Métodos HTTP permitidos para este rol (vacío = todos) */
  methods?: string[];
  roles: Role[];
}

// ─── Tabla de permisos explícita ──────────────────────────────────────────────
// Rutas que permiten roles distintos de ADMIN.
// ADMIN tiene acceso a TODO — solo necesita aparecer aquí si se quiere
// restringir a un subconjunto de roles.
//
// Formato: pathname (sin query params) → array de permisos por rol.
// Si una ruta NO aparece aquí, se aplica el default ADMIN-only.
const ROUTE_PERMISSIONS: Record<string, RoutePermission[]> = {
  // Futuro: cuando se agregue rol SELLER
  // "/api/products": [
  //   { methods: ["GET"], roles: ["ADMIN", "SELLER", "VIEWER"] },
  //   { methods: ["POST"], roles: ["ADMIN", "SELLER"] },
  // ],
  // "/api/quick-add": [
  //   { methods: ["GET", "POST"], roles: ["ADMIN", "SELLER"] },
  // ],
};

// ─── Helper: verificar si un rol tiene acceso a una ruta+método ───────────────
function hasPermission(pathname: string, method: string, userRole: string): boolean {
  // ADMIN siempre tiene acceso
  if (userRole === "ADMIN") return true;

  // Buscar la ruta en la tabla de permisos
  const permissions = ROUTE_PERMISSIONS[pathname];
  if (!permissions) return false; // deny-by-default

  for (const perm of permissions) {
    if (!perm.roles.includes(userRole as Role)) continue;
    if (!perm.methods || perm.methods.includes(method)) return true;
  }

  return false;
}

// ─── Middleware principal ─────────────────────────────────────────────────────
export default auth((req) => {
  const request = req as unknown as NextRequest & { auth: typeof req.auth };
  const { pathname } = req.nextUrl;
  const session = req.auth;

  // ── Rutas siempre públicas ────────────────────────────────────────────────
  if (
    pathname.startsWith("/api/auth") ||                     // NextAuth
    /^\/(icon|logo|_next|offline\.html|manifest|sw\.js)/.test(pathname) // assets
  ) {
    return NextResponse.next();
  }

  // ── Endpoints de sincronización máquina-a-máquina (X-Sync-Key, no NextAuth) ─
  // IMPORTANTE: solo estos paths usan X-Sync-Key. El resto de /api/* requiere sesión.
  // /api/products/[id]/sync-stock → llamado por Disfraces Mary (DM→Publicador)
  // El handler verifica la clave internamente con requireSyncKey().
  if (/^\/api\/products\/[^/]+\/sync-stock$/.test(pathname)) {
    return NextResponse.next();
  }

  // ── Sin sesión ────────────────────────────────────────────────────────────
  if (!session?.user) {
    if (pathname === "/login") return NextResponse.next();

    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "No autenticado. Inicia sesión para continuar." },
        { status: 401 }
      );
    }

    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // ── Con sesión ────────────────────────────────────────────────────────────

  // Redirigir fuera de /login si ya hay sesión
  if (pathname === "/login") {
    return NextResponse.redirect(new URL("/", req.nextUrl.origin));
  }

  // Verificar autorización por rol (deny-by-default)
  const userRole = (session.user as { role?: string }).role ?? "";
  const method = req.method ?? "GET";

  if (!hasPermission(pathname, method, userRole)) {
    // Para páginas, redirigir a inicio con mensaje (no 403 en HTML)
    if (!pathname.startsWith("/api/")) {
      return NextResponse.redirect(new URL("/?error=unauthorized", req.nextUrl.origin));
    }
    return NextResponse.json(
      {
        error: "Acceso denegado. No tienes permisos para esta operación.",
        required: "ADMIN",
        provided: userRole || "sin rol",
      },
      { status: 403 }
    );
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico).*)"],
};
