/**
 * Middleware de autenticación y autorización — Publicador de Ventas.
 *
 * Política: DENY BY DEFAULT
 * - Sin sesión → 401 JSON (API) o redirect a /login (páginas)
 * - Con sesión pero sin rol suficiente → 403 JSON
 * - Por defecto todos los endpoints requieren rol ADMIN
 *
 * Excepciones explícitas (allowlist):
 * - /api/auth/*              → público (manejado por NextAuth)
 * - /api/sync/*              → autenticación propia por X-Sync-Key (ver sync-key.ts)
 * - /login                   → público
 * - Assets estáticos         → público
 * - /display/setup           → público (vinculación inicial del dispositivo)
 * - /display/player          → público (reproductor)
 * - /api/display/pair        → autenticación de dispositivo
 * - /api/display/playlist    → autenticación de dispositivo
 * - /api/display/assets/*    → proxy autenticado de imágenes
 *
 * Rutas del reproductor (allowlist explícita — ver isDisplayRoute):
 *   El middleware las deja pasar sin verificar sesión NextAuth.
 *   CADA HANDLER verifica individualmente el token del dispositivo.
 *   No exponen información administrativa ni acceso a sesiones de admin.
 *   Cualquier ruta nueva bajo /api/display/* NO está exenta hasta que se
 *   añada explícitamente a isDisplayRoute, evitando escapes accidentales.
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

/**
 * Verifica si un pathname es una ruta del reproductor TV permitida sin NextAuth.
 * Allowlist explícita — cualquier ruta futura bajo /api/display/* que no aparezca
 * aquí requiere sesión NextAuth igual que el resto de la aplicación.
 *
 * Rutas candidatas a Cloudflare Access Bypass:
 *   /display/setup, /display/player
 *   /api/display/pair, /api/display/playlist, /api/display/assets/*
 */
export function isDisplayRoute(pathname: string): boolean {
  // Páginas del reproductor (HTML)
  if (pathname === "/display" || pathname === "/display/setup" || pathname === "/display/player") {
    return true;
  }
  // APIs del dispositivo — allowlist explícita
  // Cada handler verifica individualmente el token del dispositivo.
  // /api/display/assets/ requiere un slideId tras el slash (no permitir barra sola).
  if (
    pathname === "/api/display/pair" ||
    pathname === "/api/display/playlist" ||
    (pathname.startsWith("/api/display/assets/") && pathname.length > "/api/display/assets/".length)
  ) {
    return true;
  }
  return false;
}

/**
 * Verifica si un pathname es una ruta de la APK móvil permitida sin NextAuth.
 * Allowlist explícita — cada handler verifica internamente el Bearer token.
 *
 * Rutas:
 *   /api/mobile/pair          → emparejamiento de dispositivo (Bearer no requerido aún)
 *   /api/mobile/products      → catálogo paginado (Bearer requerido)
 *   /api/mobile/products/*    → detalle de producto (Bearer requerido)
 *   /api/mobile/images/*      → proxy de imágenes locales (Bearer requerido)
 *   /api/mobile/categories    → categorías disponibles (Bearer requerido)
 *   /api/mobile/statuses      → estados disponibles (Bearer requerido)
 *   /api/mobile/seasons       → temporadas por categoría (Bearer requerido)
 */
export function isMobileRoute(pathname: string): boolean {
  if (pathname === "/api/mobile/pair") return true;
  if (
    pathname.startsWith("/api/mobile/products") &&
    pathname.length >= "/api/mobile/products".length
  )
    return true;
  if (
    pathname.startsWith("/api/mobile/images/") &&
    pathname.length > "/api/mobile/images/".length
  )
    return true;
  if (pathname === "/api/mobile/categories") return true;
  if (pathname === "/api/mobile/statuses") return true;
  if (pathname === "/api/mobile/seasons") return true;
  return false;
}

/**
 * Verifica si un pathname es una ruta del redireccionador de enlaces cortos.
 * /r/[slug] es público — no requiere autenticación.
 */
export function isShortLinkRoute(pathname: string): boolean {
  return pathname.startsWith("/r/") && pathname.length > "/r/".length;
}

/**
 * Verifica si un pathname es una ruta de la tienda pública (micro-tienda).
 * /tienda y /api/tienda/* son completamente públicos — no requieren autenticación.
 */
export function isPublicStoreRoute(pathname: string): boolean {
  if (pathname === "/tienda") return true;
  if (pathname === "/api/tienda") return true;
  if (pathname.startsWith("/api/tienda/") && pathname.length > "/api/tienda/".length) return true;
  return false;
}

/**
 * Rutas del módulo ML Labels que usan autenticación propia (Bearer token del agente
 * o callback OAuth sin sesión NextAuth).
 */
export function isMlLabelsAgentRoute(pathname: string): boolean {
  // Callback OAuth — el usuario vuelve de ML sin sesión activa
  if (pathname === "/api/ml-labels/callback") return true;
  // Endpoints del agente local — Bearer token, NO NextAuth
  if (pathname === "/api/ml-labels/print-jobs/pending") return true;
  if (pathname === "/api/ml-labels/agents/heartbeat") return true;
  // /api/ml-labels/print-jobs/[id] y /api/ml-labels/print-jobs/[id]/document
  if (/^\/api\/ml-labels\/print-jobs\/[^/]+(\/document)?$/.test(pathname)) return true;
  return false;
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

type Role = "ADMIN" | "SELLER" | "VIEWER" | "INVENTORY" | "CATALOG_MANAGER";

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

// ─── Rutas permitidas para CATALOG_MANAGER ────────────────────────────────────
// Patrón + métodos HTTP (array vacío = todos los métodos).
// Se revisan en orden; la primera coincidencia concede acceso.
//
// CATALOG_MANAGER puede:
//   - Gestionar el catálogo completo (productos, imágenes, publicaciones)
//   - Crear, editar, ver y borrar lógicamente cualquier producto
//   - Gestionar imágenes de cualquier producto
//   - Crear y actualizar publicaciones en Marketplace
//
// CATALOG_MANAGER NO puede:
//   - Administrar usuarios (/api/users)
//   - Acceder a finanzas ni ventas
//   - Dispositivos del escaparate (/api/showcase/devices)
//   - Eliminar publicaciones (DELETE /api/listings/[id])
//   - Borrar productos de forma permanente (el handler convierte DELETE en soft delete)
const CATALOG_MANAGER_ROUTES: { pattern: RegExp; methods: string[] }[] = [
  // Páginas base accesibles para CATALOG_MANAGER
  { pattern: /^\/$/, methods: [] },
  { pattern: /^\/dashboard$/, methods: [] },
  { pattern: /^\/catalog(\/.*)?$/, methods: [] },
  { pattern: /^\/generator(\/.*)?$/, methods: [] },
  { pattern: /^\/publisher(\/.*)?$/, methods: [] },
  { pattern: /^\/groups(\/.*)?$/, methods: [] },
  { pattern: /^\/inventory(\/.*)?$/, methods: [] },
  // Páginas del editor móvil (todas las subrutas)
  { pattern: /^\/editor(\/.*)?$/, methods: [] },
  // API del editor: borradores (el handler decide qué borradores mostrar según rol)
  { pattern: /^\/api\/editor\/products(\/.*)?$/, methods: [] },
  // Temporadas y categorías: listar
  { pattern: /^\/api\/seasons$/, methods: ["GET"] },
  { pattern: /^\/api\/categories$/, methods: ["GET"] },
  // Productos: listar y crear
  { pattern: /^\/api\/products$/, methods: ["GET", "POST"] },
  // Producto individual: ver, editar, eliminar (soft delete en handler para CATALOG_MANAGER)
  { pattern: /^\/api\/products\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  // Exportar catálogo CSV
  { pattern: /^\/api\/products\/export$/, methods: ["GET"] },
  // Imágenes de productos: todas las operaciones
  { pattern: /^\/api\/products\/[^/]+\/images$/, methods: ["GET", "POST", "DELETE", "PUT"] },
  // Publicaciones: listar y crear
  { pattern: /^\/api\/listings$/, methods: ["GET", "POST"] },
  // Publicación individual: ver y actualizar estado (no eliminar)
  { pattern: /^\/api\/listings\/[^/]+$/, methods: ["GET", "PUT"] },
  // Compartir publicación a un grupo de Facebook (flujo de extensión Chrome)
  { pattern: /^\/api\/listings\/[^/]+\/share$/, methods: ["POST"] },
  // Showcase (TV) — CATALOG_MANAGER puede gestionar contenido pero no dispositivos
  { pattern: /^\/showcase(\/editor)?$/, methods: [] },
  { pattern: /^\/api\/showcase\/slides(\/.*)?$/, methods: [] },
  { pattern: /^\/api\/showcase\/publish$/, methods: [] },
  { pattern: /^\/api\/showcase\/images$/, methods: ["POST"] },
  // Dashboard y stats
  { pattern: /^\/api\/stats$/, methods: ["GET"] },
  // Perfil del usuario actual
  { pattern: /^\/api\/me$/, methods: ["GET"] },
  // Generador de contenido IA
  { pattern: /^\/api\/generate$/, methods: ["POST"] },
  // Plantillas del generador
  { pattern: /^\/api\/templates$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/templates\/[^/]+$/, methods: ["DELETE"] },
  // Borradores (generator y publisher)
  { pattern: /^\/api\/drafts$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/drafts\/[^/]+$/, methods: ["GET", "DELETE"] },
  // Grupos de Facebook
  { pattern: /^\/api\/groups$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/groups\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  // Variantes de producto
  { pattern: /^\/api\/products\/[^/]+\/variants$/, methods: ["GET", "POST", "DELETE"] },
  // Historial de precios
  { pattern: /^\/api\/products\/[^/]+\/price-history$/, methods: ["GET"] },
  // Movimientos de inventario
  { pattern: /^\/api\/products\/[^/]+\/inventory$/, methods: ["GET", "POST"] },
  // Alertas de inventario
  { pattern: /^\/api\/inventory\/alerts$/, methods: ["GET"] },
  // Precios y comisiones por canal
  { pattern: /^\/api\/channel-prices$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/channel-commissions$/, methods: ["GET"] },
  // Escáner de productos
  { pattern: /^\/scan$/, methods: [] },
  // Asistente IA
  { pattern: /^\/assistant$/, methods: [] },
  { pattern: /^\/api\/chat$/, methods: ["POST"] },
  // Acciones rápidas móviles
  { pattern: /^\/quick-actions$/, methods: [] },
  // Etiquetas imprimibles
  { pattern: /^\/labels$/, methods: [] },
  // Notificaciones
  { pattern: /^\/api\/notifications$/, methods: ["GET", "POST"] },
  // Búsqueda global
  { pattern: /^\/api\/search$/, methods: ["GET"] },
  // Devoluciones
  { pattern: /^\/returns$/, methods: [] },
  { pattern: /^\/api\/returns$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/returns\/[^/]+$/, methods: ["GET", "PUT"] },
  // Edición rápida de producto (stock/precio desde móvil)
  { pattern: /^\/api\/products\/[^/]+\/quick-edit$/, methods: ["PATCH"] },
  // Proveedores
  { pattern: /^\/suppliers$/, methods: [] },
  { pattern: /^\/api\/suppliers$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/suppliers\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  // Órdenes de compra
  { pattern: /^\/purchase-orders$/, methods: [] },
  { pattern: /^\/api\/purchase-orders$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/purchase-orders\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  { pattern: /^\/api\/purchase-orders\/[^/]+\/receive$/, methods: ["POST"] },
  // Cola de publicaciones
  { pattern: /^\/publish-queue$/, methods: [] },
  { pattern: /^\/api\/publish-queue$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/publish-queue\/[^/]+$/, methods: ["PATCH", "DELETE"] },
  // Flujo quick-add
  { pattern: /^\/api\/quick-add$/, methods: ["GET", "POST"] },
  // Importación de CSV/Excel
  { pattern: /^\/api\/import$/, methods: ["POST"] },
  // QR Links — página y API
  { pattern: /^\/qr$/, methods: [] },
  { pattern: /^\/api\/links$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/links\/stats$/, methods: ["GET"] },
  { pattern: /^\/api\/links\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  { pattern: /^\/api\/links\/[^/]+\/stats$/, methods: ["GET"] },
  // Promociones — página y API
  { pattern: /^\/promotions$/, methods: [] },
  { pattern: /^\/api\/promotions$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/promotions\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  { pattern: /^\/api\/promotions\/[^/]+\/products$/, methods: ["POST", "DELETE"] },
  // Pedidos — página y API
  { pattern: /^\/orders$/, methods: [] },
  { pattern: /^\/api\/orders$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/orders\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  // Clientes — página y API
  { pattern: /^\/customers$/, methods: [] },
  { pattern: /^\/api\/customers$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/customers\/[^/]+$/, methods: ["GET", "PUT"] },
  // Reportes — página y API (solo lectura)
  { pattern: /^\/reports$/, methods: [] },
  { pattern: /^\/api\/reports$/, methods: ["GET"] },
  { pattern: /^\/api\/reports\/export$/, methods: ["GET"] },
  // Gastos — página y API
  { pattern: /^\/expenses$/, methods: [] },
  { pattern: /^\/api\/expenses$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/expenses\/summary$/, methods: ["GET"] },
  { pattern: /^\/api\/expenses\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  // Campañas — página y API
  { pattern: /^\/campaigns$/, methods: [] },
  { pattern: /^\/api\/campaigns$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/campaigns\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  { pattern: /^\/api\/campaigns\/[^/]+\/products$/, methods: ["POST", "DELETE"] },
  // ML Labels — páginas y APIs
  { pattern: /^\/ml-labels(\/.*)?$/, methods: [] },
  { pattern: /^\/api\/ml-labels\/accounts$/, methods: ["GET"] },
  { pattern: /^\/api\/ml-labels\/accounts\/[^/]+$/, methods: ["PUT"] },
  { pattern: /^\/api\/ml-labels\/accounts\/[^/]+\/disconnect$/, methods: ["POST"] },
  { pattern: /^\/api\/ml-labels\/accounts\/[^/]+\/reconnect$/, methods: ["POST"] },
  { pattern: /^\/api\/ml-labels\/orders$/, methods: ["GET"] },
  { pattern: /^\/api\/ml-labels\/labels$/, methods: ["GET"] },
  { pattern: /^\/api\/ml-labels\/labels\/[^/]+$/, methods: ["GET"] },
  { pattern: /^\/api\/ml-labels\/print-jobs$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/ml-labels\/print-jobs\/[^/]+$/, methods: ["PATCH"] },
  { pattern: /^\/api\/ml-labels\/print-jobs\/[^/]+\/reprint$/, methods: ["POST"] },
  { pattern: /^\/api\/ml-labels\/agents$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/ml-labels\/stats$/, methods: ["GET"] },
];

// ─── Helper: verificar si un rol tiene acceso a una ruta+método ───────────────
function hasPermission(pathname: string, method: string, userRole: string): boolean {
  // ADMIN siempre tiene acceso
  if (userRole === "ADMIN") return true;

  // CATALOG_MANAGER — tabla de rutas con patrones regex
  if (userRole === "CATALOG_MANAGER") {
    return CATALOG_MANAGER_ROUTES.some((route) => {
      if (!route.pattern.test(pathname)) return false;
      if (route.methods.length === 0) return true;
      return route.methods.includes(method);
    });
  }

  // Resto de roles — tabla estática de permisos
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

  // ── Rutas del reproductor TV — allowlist explícita ────────────────────────
  // No requieren sesión NextAuth. Cada handler verifica el token del dispositivo.
  // Cualquier ruta nueva bajo /api/display/* NO aparece aquí hasta que se añada
  // explícitamente, garantizando que no quede exenta de autenticación por accidente.
  if (isDisplayRoute(pathname)) {
    return NextResponse.next();
  }

  // ── Rutas de la APK móvil — allowlist explícita ───────────────────────────
  // No requieren sesión NextAuth. Cada handler verifica el Bearer token internamente.
  // Cualquier ruta nueva bajo /api/mobile/* NO aparece aquí hasta que se añada
  // explícitamente a isMobileRoute.
  if (isMobileRoute(pathname)) {
    return NextResponse.next();
  }

  // ── Redireccionador de enlaces cortos — ruta pública ─────────────────────
  // /r/[slug] no requiere autenticación. El handler valida el enlace internamente.
  if (isShortLinkRoute(pathname)) {
    return NextResponse.next();
  }

  // ── Tienda pública (micro-tienda) — completamente público ────────────────
  // /tienda y /api/tienda/* no requieren autenticación.
  if (isPublicStoreRoute(pathname)) {
    return NextResponse.next();
  }

  // ── Proxy de imágenes — público (las imágenes ya son públicas en la tienda)
  if (pathname === "/api/img") {
    return NextResponse.next();
  }

  // ── ML Labels: agente local — autenticación propia por Bearer token ─────
  // El callback OAuth es público (el usuario vuelve de ML sin sesión activa).
  // Los endpoints del agente verifican el token internamente.
  if (isMlLabelsAgentRoute(pathname)) {
    return NextResponse.next();
  }

  // ── Jobs API — autenticación propia por X-Job-Key o sesión ADMIN ─────────
  // POST /api/jobs puede ser llamado por cron externo con X-Job-Key header.
  // El handler verifica la clave o sesión internamente.
  if (pathname === "/api/jobs" && request.headers.get("x-job-key")) {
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
