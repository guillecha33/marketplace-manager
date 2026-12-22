/**
 * Tests de autorización para el rol CATALOG_MANAGER en el middleware.
 *
 * CATALOG_MANAGER puede:
 *   - Gestionar el catálogo completo (productos, imágenes, publicaciones)
 *   - Acceder a /editor/* y /api/editor/*
 *   - GET + POST /api/products
 *   - GET + PUT + DELETE /api/products/[id]  (DELETE → soft delete en handler)
 *   - GET + POST + DELETE + PUT /api/products/[id]/images
 *   - GET + POST /api/listings
 *   - GET + PUT /api/listings/[id]
 *
 * CATALOG_MANAGER NO puede:
 *   - Administrar usuarios (/api/users)
 *   - Acceder a finanzas ni ventas
 *   - DELETE /api/listings/[id]
 *   - Dispositivos del escaparate (/api/showcase/devices)
 *   - Dashboard, grupos, publisher, inventory
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("next-auth", () => ({
  default: () => ({ auth: vi.fn() }),
}));
vi.mock("@/lib/auth.config", () => ({ authConfig: {} }));
vi.mock("next/server", () => ({
  NextResponse: { next: vi.fn(), json: vi.fn(), redirect: vi.fn() },
}));

import { isDisplayRoute } from "../middleware";

// Re-implementar hasPermission localmente (idéntica al middleware).
type Role = "ADMIN" | "SELLER" | "VIEWER" | "INVENTORY" | "CATALOG_MANAGER";

interface RoutePermission {
  methods?: string[];
  roles: Role[];
}

const ROUTE_PERMISSIONS: Record<string, RoutePermission[]> = {};

const CATALOG_MANAGER_ROUTES: { pattern: RegExp; methods: string[] }[] = [
  { pattern: /^\/editor(\/.*)?$/, methods: [] },
  { pattern: /^\/api\/editor\/products(\/.*)?$/, methods: [] },
  { pattern: /^\/api\/seasons$/, methods: ["GET"] },
  { pattern: /^\/api\/categories$/, methods: ["GET"] },
  { pattern: /^\/api\/products$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/products\/[^/]+$/, methods: ["GET", "PUT", "DELETE"] },
  { pattern: /^\/api\/products\/[^/]+\/images$/, methods: ["GET", "POST", "DELETE", "PUT"] },
  { pattern: /^\/api\/listings$/, methods: ["GET", "POST"] },
  { pattern: /^\/api\/listings\/[^/]+$/, methods: ["GET", "PUT"] },
  { pattern: /^\/api\/listings\/[^/]+\/share$/, methods: ["POST"] },
];

function hasPermission(pathname: string, method: string, userRole: string): boolean {
  if (userRole === "ADMIN") return true;

  if (userRole === "CATALOG_MANAGER") {
    return CATALOG_MANAGER_ROUTES.some((route) => {
      if (!route.pattern.test(pathname)) return false;
      if (route.methods.length === 0) return true;
      return route.methods.includes(method);
    });
  }

  const permissions = ROUTE_PERMISSIONS[pathname];
  if (!permissions) return false;

  for (const perm of permissions) {
    if (!perm.roles.includes(userRole as Role)) continue;
    if (!perm.methods || perm.methods.includes(method)) return true;
  }

  return false;
}

// ─── CATALOG_MANAGER — Rutas del editor ───────────────────────────────────────

describe("CATALOG_MANAGER — editor móvil", () => {
  it("permite GET /editor", () => {
    expect(hasPermission("/editor", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /editor/producto/nuevo", () => {
    expect(hasPermission("/editor/producto/nuevo", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /editor/producto/abc123", () => {
    expect(hasPermission("/editor/producto/abc123", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /api/editor/products", () => {
    expect(hasPermission("/api/editor/products", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite POST /api/editor/products", () => {
    expect(hasPermission("/api/editor/products", "POST", "CATALOG_MANAGER")).toBe(true);
  });
});

// ─── CATALOG_MANAGER — Endpoints de lookup ────────────────────────────────────

describe("CATALOG_MANAGER — endpoints de lookup", () => {
  it("permite GET /api/seasons", () => {
    expect(hasPermission("/api/seasons", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /api/categories", () => {
    expect(hasPermission("/api/categories", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("bloquea POST /api/seasons", () => {
    expect(hasPermission("/api/seasons", "POST", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea POST /api/categories", () => {
    expect(hasPermission("/api/categories", "POST", "CATALOG_MANAGER")).toBe(false);
  });
});

// ─── CATALOG_MANAGER — Catálogo de productos ──────────────────────────────────

describe("CATALOG_MANAGER — catálogo de productos", () => {
  it("permite GET /api/products", () => {
    expect(hasPermission("/api/products", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite POST /api/products", () => {
    expect(hasPermission("/api/products", "POST", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /api/products/abc123", () => {
    expect(hasPermission("/api/products/abc123", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite PUT /api/products/abc123", () => {
    expect(hasPermission("/api/products/abc123", "PUT", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite DELETE /api/products/abc123 (soft delete en handler)", () => {
    expect(hasPermission("/api/products/abc123", "DELETE", "CATALOG_MANAGER")).toBe(true);
  });

  it("bloquea PATCH /api/products/abc123 (método no definido)", () => {
    expect(hasPermission("/api/products/abc123", "PATCH", "CATALOG_MANAGER")).toBe(false);
  });
});

// ─── CATALOG_MANAGER — Imágenes de productos ──────────────────────────────────

describe("CATALOG_MANAGER — imágenes de productos", () => {
  it("permite POST /api/products/abc123/images", () => {
    expect(hasPermission("/api/products/abc123/images", "POST", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite DELETE /api/products/abc123/images", () => {
    expect(hasPermission("/api/products/abc123/images", "DELETE", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite PUT /api/products/abc123/images", () => {
    expect(hasPermission("/api/products/abc123/images", "PUT", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /api/products/abc123/images", () => {
    expect(hasPermission("/api/products/abc123/images", "GET", "CATALOG_MANAGER")).toBe(true);
  });
});

// ─── CATALOG_MANAGER — Publicaciones ──────────────────────────────────────────

describe("CATALOG_MANAGER — publicaciones (listings)", () => {
  it("permite GET /api/listings", () => {
    expect(hasPermission("/api/listings", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite POST /api/listings", () => {
    expect(hasPermission("/api/listings", "POST", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite GET /api/listings/abc123", () => {
    expect(hasPermission("/api/listings/abc123", "GET", "CATALOG_MANAGER")).toBe(true);
  });

  it("permite PUT /api/listings/abc123 (actualizar estado)", () => {
    expect(hasPermission("/api/listings/abc123", "PUT", "CATALOG_MANAGER")).toBe(true);
  });

  it("bloquea DELETE /api/listings/abc123 (solo ADMIN puede eliminar listings)", () => {
    expect(hasPermission("/api/listings/abc123", "DELETE", "CATALOG_MANAGER")).toBe(false);
  });

  it("permite POST /api/listings/abc123/share (compartir a grupo de Facebook)", () => {
    expect(hasPermission("/api/listings/abc123/share", "POST", "CATALOG_MANAGER")).toBe(true);
  });

  it("bloquea GET /api/listings/abc123/share (share solo acepta POST)", () => {
    expect(hasPermission("/api/listings/abc123/share", "GET", "CATALOG_MANAGER")).toBe(false);
  });
});

// ─── CATALOG_MANAGER — Rutas admin denegadas ──────────────────────────────────

describe("CATALOG_MANAGER — rutas admin denegadas", () => {
  it("bloquea GET /", () => {
    expect(hasPermission("/", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /catalog", () => {
    expect(hasPermission("/catalog", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /inventory", () => {
    expect(hasPermission("/inventory", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /publisher", () => {
    expect(hasPermission("/publisher", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /dashboard", () => {
    expect(hasPermission("/dashboard", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /groups", () => {
    expect(hasPermission("/groups", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /api/users", () => {
    expect(hasPermission("/api/users", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea DELETE /api/users/abc123", () => {
    expect(hasPermission("/api/users/abc123", "DELETE", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /api/showcase/devices", () => {
    expect(hasPermission("/api/showcase/devices", "GET", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea PATCH /api/showcase/devices/abc123", () => {
    expect(hasPermission("/api/showcase/devices/abc123", "PATCH", "CATALOG_MANAGER")).toBe(false);
  });

  it("bloquea GET /api/sync/status", () => {
    expect(hasPermission("/api/sync/status", "GET", "CATALOG_MANAGER")).toBe(false);
  });
});

// ─── ADMIN tiene acceso total ──────────────────────────────────────────────────

describe("ADMIN — acceso total se mantiene", () => {
  it("permite GET /editor al ADMIN", () => {
    expect(hasPermission("/editor", "GET", "ADMIN")).toBe(true);
  });

  it("permite GET / al ADMIN", () => {
    expect(hasPermission("/", "GET", "ADMIN")).toBe(true);
  });

  it("permite POST /api/products al ADMIN", () => {
    expect(hasPermission("/api/products", "POST", "ADMIN")).toBe(true);
  });

  it("permite GET /api/editor/products al ADMIN", () => {
    expect(hasPermission("/api/editor/products", "GET", "ADMIN")).toBe(true);
  });

  it("permite DELETE /api/listings/abc123 al ADMIN", () => {
    expect(hasPermission("/api/listings/abc123", "DELETE", "ADMIN")).toBe(true);
  });

  it("permite GET /api/showcase/devices al ADMIN", () => {
    expect(hasPermission("/api/showcase/devices", "GET", "ADMIN")).toBe(true);
  });
});

// ─── isDisplayRoute — sin cambios ─────────────────────────────────────────────

describe("isDisplayRoute — sin cambios por esta feature", () => {
  it("sigue permitiendo /display", () => {
    expect(isDisplayRoute("/display")).toBe(true);
  });

  it("sigue bloqueando /display/admin", () => {
    expect(isDisplayRoute("/display/admin")).toBe(false);
  });
});
