/**
 * Tests para:
 * - GET/POST /api/links         — listar y crear enlaces cortos
 * - GET/PUT/DELETE /api/links/[id] — CRUD individual
 * - GET /api/links/[id]/stats   — estadísticas por enlace
 * - GET /api/links/stats        — dashboard QR
 * - GET /r/[slug]               — redirección pública
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const mockDb = {
  shortLink: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    groupBy: vi.fn(),
  },
  linkClick: {
    count: vi.fn(),
    create: vi.fn(),
    groupBy: vi.fn(),
  },
  $queryRaw: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: linksGET, POST: linksPOST } = await import(
  "../app/api/links/route"
);
const {
  GET: linkDetailGET,
  PUT: linkDetailPUT,
  DELETE: linkDetailDELETE,
} = await import("../app/api/links/[id]/route");
const { GET: linkStatsGET } = await import(
  "../app/api/links/[id]/stats/route"
);
const { GET: dashStatsGET } = await import("../app/api/links/stats/route");
const { GET: redirectGET } = await import("../app/r/[slug]/route");

// ─── GET /api/links ─────────────────────────────────────────────────────────

describe("GET /api/links", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await linksGET(new NextRequest("http://localhost/api/links"));
    expect(res.status).toBe(401);
  });

  it("retorna enlaces paginados", async () => {
    mockDb.shortLink.findMany.mockResolvedValue([
      { id: "l1", slug: "promo1", destination: "https://example.com", clicks: 5 },
    ]);
    mockDb.shortLink.count.mockResolvedValue(1);

    const res = await linksGET(new NextRequest("http://localhost/api/links"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.links).toHaveLength(1);
    expect(data.total).toBe(1);
  });
});

// ─── POST /api/links ────────────────────────────────────────────────────────

describe("POST /api/links", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await linksPOST(new NextRequest("http://localhost/api/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destination: "https://example.com" }),
    }));
    expect(res.status).toBe(401);
  });

  it("URL inválida → 400", async () => {
    const res = await linksPOST(new NextRequest("http://localhost/api/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destination: "not-a-url" }),
    }));
    expect(res.status).toBe(400);
  });

  it("crea enlace con slug auto-generado", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue(null);
    mockDb.shortLink.create.mockResolvedValue({
      id: "l-new", slug: "abc123", destination: "https://example.com",
    });

    const res = await linksPOST(new NextRequest("http://localhost/api/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destination: "https://example.com" }),
    }));
    expect(res.status).toBe(201);
    expect(mockDb.shortLink.create).toHaveBeenCalled();
  });

  it("slug duplicado → 409", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({ id: "existing" });

    const res = await linksPOST(new NextRequest("http://localhost/api/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ destination: "https://example.com", slug: "taken" }),
    }));
    expect(res.status).toBe(409);
  });
});

// ─── GET/PUT/DELETE /api/links/[id] ─────────────────────────────────────────

describe("GET /api/links/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "l1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await linkDetailGET(new NextRequest("http://localhost/api/links/l1"), ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue(null);
    const res = await linkDetailGET(new NextRequest("http://localhost/api/links/l1"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle con clicks recientes", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({
      id: "l1", slug: "promo", destination: "https://example.com",
      clickLogs: [{ id: "cl1", referer: null, device: "mobile", createdAt: new Date() }],
    });
    const res = await linkDetailGET(new NextRequest("http://localhost/api/links/l1"), ctx);
    expect(res.status).toBe(200);
  });
});

describe("PUT /api/links/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "l1" }) };

  it("no encontrado → 404", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue(null);
    const res = await linkDetailPUT(new NextRequest("http://localhost/api/links/l1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated" }),
    }), ctx);
    expect(res.status).toBe(404);
  });

  it("slug duplicado → 409", async () => {
    mockDb.shortLink.findUnique
      .mockResolvedValueOnce({ id: "l1", slug: "old-slug" }) // existing
      .mockResolvedValueOnce({ id: "l2", slug: "taken" }); // slug check

    const res = await linkDetailPUT(new NextRequest("http://localhost/api/links/l1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: "taken" }),
    }), ctx);
    expect(res.status).toBe(409);
  });

  it("actualiza correctamente", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({ id: "l1", slug: "old" });
    mockDb.shortLink.update.mockResolvedValue({ id: "l1", active: false });

    const res = await linkDetailPUT(new NextRequest("http://localhost/api/links/l1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/links/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "l1" }) };

  it("no encontrado → 404", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue(null);
    const res = await linkDetailDELETE(new NextRequest("http://localhost/api/links/l1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(404);
  });

  it("elimina correctamente", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({ id: "l1" });
    mockDb.shortLink.delete.mockResolvedValue({});
    const res = await linkDetailDELETE(new NextRequest("http://localhost/api/links/l1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
  });
});

// ─── GET /api/links/[id]/stats ──────────────────────────────────────────────

describe("GET /api/links/[id]/stats", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "l1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await linkStatsGET(new NextRequest("http://localhost/api/links/l1/stats"), ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue(null);
    const res = await linkStatsGET(new NextRequest("http://localhost/api/links/l1/stats"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna estadísticas", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({
      id: "l1", slug: "promo", title: "Promo", clicks: 50,
    });
    mockDb.$queryRaw.mockResolvedValue([]);
    mockDb.linkClick.groupBy.mockResolvedValue([
      { device: "mobile", _count: { _all: 30 } },
      { device: "desktop", _count: { _all: 20 } },
    ]);

    const res = await linkStatsGET(new NextRequest("http://localhost/api/links/l1/stats"), ctx);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.totalClicks).toBe(50);
    expect(data.devices.mobile).toBe(30);
  });
});

// ─── GET /api/links/stats (dashboard) ───────────────────────────────────────

describe("GET /api/links/stats", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await dashStatsGET(new NextRequest("http://localhost/api/links/stats"));
    expect(res.status).toBe(401);
  });

  it("retorna estadísticas del dashboard", async () => {
    mockDb.shortLink.count.mockResolvedValue(10);
    mockDb.linkClick.count.mockResolvedValue(100);
    mockDb.$queryRaw.mockResolvedValue([]);
    mockDb.shortLink.findMany.mockResolvedValue([
      { id: "l1", slug: "top", title: "Top Link", clicks: 50 },
    ]);
    mockDb.shortLink.groupBy.mockResolvedValue([
      { campaign: "verano", _count: { _all: 3 }, _sum: { clicks: 80 } },
    ]);

    const res = await dashStatsGET(new NextRequest("http://localhost/api/links/stats"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.totalClicks).toBe(100);
    expect(data.activeLinks).toBe(10);
    expect(data.topLinks).toHaveLength(1);
    expect(data.campaigns).toHaveLength(1);
  });
});

// ─── GET /r/[slug] (redirect) ──────────────────────────────────────────────

describe("GET /r/[slug]", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("slug no encontrado → redirect a /?ref=not-found", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue(null);
    const ctx = { params: Promise.resolve({ slug: "missing" }) };
    const res = await redirectGET(new NextRequest("http://localhost/r/missing"), ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("ref=not-found");
  });

  it("enlace inactivo → redirect a /?ref=inactive", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({
      id: "l1", destination: "https://example.com", active: false, expiresAt: null,
    });
    const ctx = { params: Promise.resolve({ slug: "inactive" }) };
    const res = await redirectGET(new NextRequest("http://localhost/r/inactive"), ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("ref=inactive");
  });

  it("enlace expirado → redirect a /?ref=expired", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({
      id: "l1", destination: "https://example.com", active: true,
      expiresAt: new Date("2020-01-01"),
    });
    const ctx = { params: Promise.resolve({ slug: "expired" }) };
    const res = await redirectGET(new NextRequest("http://localhost/r/expired"), ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("ref=expired");
  });

  it("enlace activo → redirect 302 al destino", async () => {
    mockDb.shortLink.findUnique.mockResolvedValue({
      id: "l1", destination: "https://example.com/product/123", active: true, expiresAt: null,
    });
    mockDb.shortLink.update.mockResolvedValue({});
    mockDb.linkClick.create.mockResolvedValue({});

    const ctx = { params: Promise.resolve({ slug: "promo" }) };
    const res = await redirectGET(new NextRequest("http://localhost/r/promo"), ctx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com/product/123");
  });
});
