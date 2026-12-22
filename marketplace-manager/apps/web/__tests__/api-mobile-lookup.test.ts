/**
 * Tests de los endpoints de lookup de la API móvil:
 *   GET /api/mobile/categories
 *   GET /api/mobile/statuses
 *   GET /api/mobile/seasons
 *
 * Todos requieren Bearer token de dispositivo móvil.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { hashToken } from "@/lib/mobile-auth";

// ─── Mock de autenticación móvil ──────────────────────────────────────────────
const mockAuthenticateMobileDevice = vi.fn();
vi.mock("@/lib/mobile-api-auth", () => ({
  authenticateMobileDevice: mockAuthenticateMobileDevice,
}));

// ─── Mock de Prisma ───────────────────────────────────────────────────────────
const mockDb = {
  product: { findMany: vi.fn() },
  mobileDevice: { findFirst: vi.fn() },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ─── Importar después de mocks ────────────────────────────────────────────────
const { GET: categoriesGET } = await import("../app/api/mobile/categories/route");
const { GET: statusesGET } = await import("../app/api/mobile/statuses/route");
const { GET: seasonsGET } = await import("../app/api/mobile/seasons/route");

const VALID_TOKEN = "a".repeat(64);
const TOKEN_HASH = hashToken(VALID_TOKEN);
const fakeDevice = { id: "device-1", lastSeenAt: null };

function makeAuthRequest(url: string) {
  return new NextRequest(url, {
    headers: { Authorization: `Bearer ${VALID_TOKEN}` },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/categories
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/categories", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateMobileDevice.mockResolvedValue(fakeDevice);
  });

  it("sin token → 401", async () => {
    mockAuthenticateMobileDevice.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/mobile/categories");
    const res = await categoriesGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna categorías ordenadas (excluye vacíos)", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { category: "Disfraces" },
      { category: "Accesorios" },
      { category: "  " }, // vacío con espacios
    ]);

    const req = makeAuthRequest("http://localhost/api/mobile/categories");
    const res = await categoriesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.categories).toEqual(["Accesorios", "Disfraces"]);
  });

  it("retorna array vacío si no hay productos", async () => {
    mockDb.product.findMany.mockResolvedValue([]);
    const req = makeAuthRequest("http://localhost/api/mobile/categories");
    const res = await categoriesGET(req);
    const data = await res.json();
    expect(data.categories).toEqual([]);
  });

  it("consulta solo productos no eliminados y no DRAFT", async () => {
    mockDb.product.findMany.mockResolvedValue([]);
    const req = makeAuthRequest("http://localhost/api/mobile/categories");
    await categoriesGET(req);
    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.deletedAt).toBeNull();
    expect(whereArg.status).toEqual({ not: "DRAFT" });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/statuses
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/statuses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateMobileDevice.mockResolvedValue(fakeDevice);
  });

  it("sin token → 401", async () => {
    mockAuthenticateMobileDevice.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/mobile/statuses");
    const res = await statusesGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna lista de estados móviles (sin DRAFT)", async () => {
    const req = makeAuthRequest("http://localhost/api/mobile/statuses");
    const res = await statusesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.statuses).toContain("ACTIVE");
    expect(data.statuses).toContain("OUT_OF_STOCK");
    expect(data.statuses).toContain("PAUSED");
    expect(data.statuses).toContain("SOLD");
    expect(data.statuses).not.toContain("DRAFT");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/seasons
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/seasons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateMobileDevice.mockResolvedValue(fakeDevice);
  });

  it("sin token → 401", async () => {
    mockAuthenticateMobileDevice.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/mobile/seasons");
    const res = await seasonsGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna temporadas ordenadas", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { season: "Navidad" },
      { season: "Halloween" },
    ]);

    const req = makeAuthRequest("http://localhost/api/mobile/seasons");
    const res = await seasonsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.seasons).toEqual(["Halloween", "Navidad"]);
  });

  it("filtra por categoría cuando se pasa el parámetro", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/seasons?category=Disfraces"
    );
    await seasonsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.category).toEqual({
      equals: "Disfraces",
      mode: "insensitive",
    });
  });

  it("sin filtro de categoría → no incluye filtro de categoría en la query", async () => {
    mockDb.product.findMany.mockResolvedValue([]);
    const req = makeAuthRequest("http://localhost/api/mobile/seasons");
    await seasonsGET(req);
    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.category).toBeUndefined();
  });

  it("retorna array vacío si no hay temporadas", async () => {
    mockDb.product.findMany.mockResolvedValue([]);
    const req = makeAuthRequest("http://localhost/api/mobile/seasons");
    const res = await seasonsGET(req);
    const data = await res.json();
    expect(data.seasons).toEqual([]);
  });
});
