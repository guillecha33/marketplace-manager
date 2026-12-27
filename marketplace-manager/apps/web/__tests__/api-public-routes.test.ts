/**
 * Tests para rutas públicas (sin autenticación):
 * - GET /api/img (proxy de imágenes con anti-SSRF)
 * - GET /api/tienda (catálogo público)
 * - GET /api/tienda/[id] (detalle público)
 */
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";

// ─── Mocks para /api/img ───────────────────────────────────────────────────

const mockFetchResponse = {
  ok: true,
  status: 200,
  headers: new Headers({ "content-type": "image/webp" }),
  arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(100)),
};

const originalFetch = globalThis.fetch;

// ─── Mocks para /api/tienda ────────────────────────────────────────────────

const mockDb = {
  product: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// --- Import after mocks ---
const { GET: imgGET } = await import("../app/api/img/route");
const { GET: tiendaGET } = await import("../app/api/tienda/route");
const { GET: tiendaDetailGET } = await import("../app/api/tienda/[id]/route");

// ─── GET /api/img ──────────────────────────────────────────────────────────

describe("GET /api/img", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue(mockFetchResponse);
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it("sin url → 400", async () => {
    const req = new NextRequest("http://localhost/api/img");
    const res = await imgGET(req);
    expect(res.status).toBe(400);
  });

  it("URL inválida → 400", async () => {
    const req = new NextRequest("http://localhost/api/img?url=not-a-url");
    const res = await imgGET(req);
    expect(res.status).toBe(400);
  });

  it("protocolo no HTTP → 400", async () => {
    const req = new NextRequest(
      "http://localhost/api/img?url=ftp://disfracesmary.com/img.jpg"
    );
    const res = await imgGET(req);
    expect(res.status).toBe(400);
  });

  it("host no permitido → 403 (anti-SSRF)", async () => {
    const req = new NextRequest(
      "http://localhost/api/img?url=https://evil.com/secret.jpg"
    );
    const res = await imgGET(req);
    expect(res.status).toBe(403);
  });

  it("host permitido → proxy exitoso", async () => {
    mockFetchResponse.arrayBuffer.mockResolvedValue(new ArrayBuffer(50));
    const req = new NextRequest(
      "http://localhost/api/img?url=https://www.disfracesmary.com/uploads/foto.webp"
    );
    const res = await imgGET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toContain("max-age=86400");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("manager.disfracesmary.com es host permitido", async () => {
    mockFetchResponse.arrayBuffer.mockResolvedValue(new ArrayBuffer(50));
    const req = new NextRequest(
      "http://localhost/api/img?url=https://manager.disfracesmary.com/uploads/foto.jpg"
    );
    const res = await imgGET(req);
    expect(res.status).toBe(200);
  });

  it("upstream no-OK → retorna status upstream", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    });
    const req = new NextRequest(
      "http://localhost/api/img?url=https://disfracesmary.com/no-existe.jpg"
    );
    const res = await imgGET(req);
    expect(res.status).toBe(404);
  });

  it("fetch falla → 502", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("timeout"));
    const req = new NextRequest(
      "http://localhost/api/img?url=https://disfracesmary.com/foto.jpg"
    );
    const res = await imgGET(req);
    expect(res.status).toBe(502);
  });
});

// ─── GET /api/tienda ───────────────────────────────────────────────────────

describe("GET /api/tienda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna catálogo público con productos activos", async () => {
    mockDb.product.findMany
      // 1st call: paginated products
      .mockResolvedValueOnce([
        {
          id: "p1",
          title: "Bruja",
          price: 199,
          salePrice: null,
          category: "Disfraces",
          season: "Halloween",
          condition: "new",
          images: [{ url: "/uploads/bruja.jpg" }],
        },
      ])
      // 3rd call: distinct categories
      .mockResolvedValueOnce([{ category: "Disfraces" }])
      // 4th call: distinct seasons
      .mockResolvedValueOnce([{ season: "Halloween" }]);
    mockDb.product.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/tienda");
    const res = await tiendaGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.products).toHaveLength(1);
    expect(data.products[0].title).toBe("Bruja");
    expect(data.products[0].coverImage).toEqual({ url: "/uploads/bruja.jpg" });
    expect(data.total).toBe(1);
    expect(data.categories).toEqual(["Disfraces"]);
    expect(data.seasons).toEqual(["Halloween"]);
  });

  it("filtra por category, season y search", async () => {
    mockDb.product.findMany.mockResolvedValue([]);
    mockDb.product.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/tienda?category=Disfraces&season=Halloween&search=bruja"
    );
    await tiendaGET(req);

    const call = mockDb.product.findMany.mock.calls[0][0];
    expect(call.where.category).toBe("Disfraces");
    expect(call.where.season).toBe("Halloween");
    expect(call.where.title).toEqual({
      contains: "bruja",
      mode: "insensitive",
    });
  });

  it("paginación con page y limit", async () => {
    mockDb.product.findMany.mockResolvedValue([]);
    mockDb.product.count.mockResolvedValue(50);

    const req = new NextRequest("http://localhost/api/tienda?page=3&limit=10");
    await tiendaGET(req);

    const call = mockDb.product.findMany.mock.calls[0][0];
    expect(call.skip).toBe(20);
    expect(call.take).toBe(10);
  });

  it("producto sin cover image → coverImage null", async () => {
    mockDb.product.findMany
      .mockResolvedValueOnce([
        {
          id: "p2",
          title: "Zombie",
          price: 150,
          salePrice: null,
          category: "Disfraces",
          season: "",
          condition: "new",
          images: [],
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    mockDb.product.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/tienda");
    const res = await tiendaGET(req);
    const data = await res.json();
    expect(data.products[0].coverImage).toBeNull();
  });
});

// ─── GET /api/tienda/[id] ──────────────────────────────────────────────────

describe("GET /api/tienda/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("producto activo → retorna detalle", async () => {
    mockDb.product.findFirst.mockResolvedValue({
      id: "p1",
      title: "Bruja Clásica",
      description: "Disfraz de bruja",
      price: 199,
      salePrice: 149,
      category: "Disfraces",
      season: "Halloween",
      condition: "new",
      stock: 5,
      images: [
        { url: "/uploads/bruja1.jpg", isCover: true, order: 0 },
        { url: "/uploads/bruja2.jpg", isCover: false, order: 1 },
      ],
    });

    const req = new NextRequest("http://localhost/api/tienda/p1");
    const res = await tiendaDetailGET(req, {
      params: Promise.resolve({ id: "p1" }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.title).toBe("Bruja Clásica");
    expect(data.images).toHaveLength(2);
    expect(data.stock).toBe(5);
  });

  it("producto no encontrado → 404", async () => {
    mockDb.product.findFirst.mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/tienda/nonexistent");
    const res = await tiendaDetailGET(req, {
      params: Promise.resolve({ id: "nonexistent" }),
    });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe("Producto no encontrado");
  });

  it("solo busca productos activos y no eliminados", async () => {
    mockDb.product.findFirst.mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/tienda/p1");
    await tiendaDetailGET(req, {
      params: Promise.resolve({ id: "p1" }),
    });

    expect(mockDb.product.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "p1", status: "ACTIVE", deletedAt: null },
      })
    );
  });
});
