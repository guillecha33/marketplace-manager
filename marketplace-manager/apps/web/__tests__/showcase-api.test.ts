/**
 * Tests de los endpoints del Escaparate Digital (Showcase):
 *   GET  /api/showcase/slides     → listar slides
 *   POST /api/showcase/slides     → crear slide
 *   GET  /api/showcase/publish    → estado de publicación
 *   POST /api/showcase/publish    → publicar
 *   DELETE /api/showcase/publish  → despublicar
 *   GET  /api/showcase/devices    → listar dispositivos
 *   POST /api/showcase/devices    → crear dispositivo
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const fakePresentation = { id: "pres-1", publishedAt: null };

vi.mock("@/lib/showcase-db", () => ({
  getOrCreatePresentation: vi.fn(() => Promise.resolve(fakePresentation)),
}));

vi.mock("@/lib/display-auth", () => ({
  generateDeviceToken: vi.fn(() => ({
    token: "tok_test_123",
    tokenHash: "hash_test_123",
  })),
}));

const mockDb = {
  slide: {
    findMany: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
  },
  presentation: {
    update: vi.fn(),
  },
  displayDevice: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: slidesGET, POST: slidesPOST } = await import(
  "../app/api/showcase/slides/route"
);
const {
  GET: publishGET,
  POST: publishPOST,
  DELETE: publishDELETE,
} = await import("../app/api/showcase/publish/route");
const { GET: devicesGET, POST: devicesPOST } = await import(
  "../app/api/showcase/devices/route"
);

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/showcase/slides
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/showcase/slides", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/slides");
    const res = await slidesGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna presentationId y slides", async () => {
    mockDb.slide.findMany.mockResolvedValue([
      { id: "s1", type: "product", order: 0, active: true, product: { id: "p1", title: "Disfraz" } },
    ]);
    const req = new NextRequest("http://localhost/api/showcase/slides");
    const res = await slidesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.presentationId).toBe("pres-1");
    expect(data.slides).toHaveLength(1);
  });

  it("retorna slides vacíos si no hay", async () => {
    mockDb.slide.findMany.mockResolvedValue([]);
    const req = new NextRequest("http://localhost/api/showcase/slides");
    const res = await slidesGET(req);
    const data = await res.json();
    expect(data.slides).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/showcase/slides
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/showcase/slides", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockDb.slide.aggregate.mockResolvedValue({ _max: { order: 2 } });
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/slides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "product", productId: "p1" }),
    });
    const res = await slidesPOST(req);
    expect(res.status).toBe(401);
  });

  it("crea slide de producto → 201", async () => {
    const created = { id: "s2", type: "product", order: 3, productId: "p1", active: true, product: null };
    mockDb.slide.create.mockResolvedValue(created);

    const req = new NextRequest("http://localhost/api/showcase/slides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "product", productId: "p1" }),
    });
    const res = await slidesPOST(req);
    expect(res.status).toBe(201);
    expect(mockDb.slide.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "product", productId: "p1", order: 3 }),
      })
    );
  });

  it("crea slide de imagen → 201", async () => {
    mockDb.slide.create.mockResolvedValue({ id: "s3", type: "image", order: 3 });

    const req = new NextRequest("http://localhost/api/showcase/slides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "image",
        imageUrl: "/uploads/banner.jpg",
        imageKey: "banner.jpg",
        imageProvider: "local",
        imageCaption: "Promo",
      }),
    });
    const res = await slidesPOST(req);
    expect(res.status).toBe(201);
  });

  it("tipo inválido → 400", async () => {
    const req = new NextRequest("http://localhost/api/showcase/slides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "video", url: "x" }),
    });
    const res = await slidesPOST(req);
    expect(res.status).toBe(400);
  });

  it("slide de producto sin productId → 400", async () => {
    const req = new NextRequest("http://localhost/api/showcase/slides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "product" }),
    });
    const res = await slidesPOST(req);
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/showcase/publish
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/showcase/publish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/publish");
    const res = await publishGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna estado de publicación", async () => {
    const req = new NextRequest("http://localhost/api/showcase/publish");
    const res = await publishGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("publishedAt");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/showcase/publish
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/showcase/publish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/publish", { method: "POST" });
    const res = await publishPOST(req);
    expect(res.status).toBe(401);
  });

  it("publica presentación → publishedAt no nulo", async () => {
    const now = new Date();
    mockDb.presentation.update.mockResolvedValue({ publishedAt: now });

    const req = new NextRequest("http://localhost/api/showcase/publish", { method: "POST" });
    const res = await publishPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.publishedAt).toBeTruthy();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/showcase/publish
// ─────────────────────────────────────────────────────────────────────────────
describe("DELETE /api/showcase/publish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/publish", { method: "DELETE" });
    const res = await publishDELETE(req);
    expect(res.status).toBe(401);
  });

  it("despublica presentación → publishedAt null", async () => {
    mockDb.presentation.update.mockResolvedValue({ publishedAt: null });

    const req = new NextRequest("http://localhost/api/showcase/publish", { method: "DELETE" });
    const res = await publishDELETE(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.publishedAt).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/showcase/devices
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/showcase/devices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/devices");
    const res = await devicesGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna lista de dispositivos", async () => {
    mockDb.displayDevice.findMany.mockResolvedValue([
      { id: "dev-1", name: "TV Sala", active: true, lastSeenAt: null },
    ]);
    const req = new NextRequest("http://localhost/api/showcase/devices");
    const res = await devicesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].name).toBe("TV Sala");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/showcase/devices
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/showcase/devices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/showcase/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "TV Tienda" }),
    });
    const res = await devicesPOST(req);
    expect(res.status).toBe(401);
  });

  it("crea dispositivo → 201", async () => {
    mockDb.displayDevice.create.mockResolvedValue({
      id: "dev-2", name: "TV Tienda", active: false, presentationId: "pres-1",
    });

    const req = new NextRequest("http://localhost/api/showcase/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "TV Tienda" }),
    });
    const res = await devicesPOST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.name).toBe("TV Tienda");
    expect(data.active).toBe(false);
  });

  it("nombre vacío → 400", async () => {
    const req = new NextRequest("http://localhost/api/showcase/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    const res = await devicesPOST(req);
    expect(res.status).toBe(400);
  });
});
