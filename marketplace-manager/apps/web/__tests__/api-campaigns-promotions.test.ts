/**
 * Tests para:
 * - GET/POST /api/campaigns         — listar y crear campañas
 * - GET/PUT/DELETE /api/campaigns/[id] — CRUD individual
 * - GET/POST /api/promotions        — listar y crear promociones
 * - GET/PUT/DELETE /api/promotions/[id] — CRUD individual
 * - POST /api/jobs                  — ejecutar workers
 * - GET /api/products/[id]/price-history — historial de precios
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

vi.mock("@/lib/jobs/publish-queue-worker", () => ({
  processPublishQueue: vi.fn().mockResolvedValue({ processed: 0 }),
}));
vi.mock("@/lib/jobs/auto-generate-worker", () => ({
  processAutoGenerate: vi.fn().mockResolvedValue({ generated: 0 }),
}));
vi.mock("@/lib/jobs/daily-report-worker", () => ({
  generateDailyReport: vi.fn().mockResolvedValue({ sent: true }),
}));
vi.mock("@/lib/disfraces-mary-sync", () => ({
  processSyncQueue: vi.fn().mockResolvedValue({ synced: 0 }),
}));

const mockDb = {
  campaign: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  campaignProduct: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
  promotion: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  promotionProduct: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
  product: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  priceHistory: {
    findMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: campaignsGET, POST: campaignsPOST } = await import(
  "../app/api/campaigns/route"
);
const {
  GET: campaignDetailGET,
  PUT: campaignDetailPUT,
  DELETE: campaignDetailDELETE,
} = await import("../app/api/campaigns/[id]/route");
const { GET: promotionsGET, POST: promotionsPOST } = await import(
  "../app/api/promotions/route"
);
const {
  GET: promotionDetailGET,
  PUT: promotionDetailPUT,
  DELETE: promotionDetailDELETE,
} = await import("../app/api/promotions/[id]/route");
const { POST: jobsPOST, GET: jobsGET } = await import(
  "../app/api/jobs/route"
);
const { GET: priceHistoryGET } = await import(
  "../app/api/products/[id]/price-history/route"
);

// ─── Campaigns ──────────────────────────────────────────────────────────────

describe("GET /api/campaigns", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await campaignsGET(new NextRequest("http://localhost/api/campaigns"));
    expect(res.status).toBe(401);
  });

  it("retorna campañas paginadas", async () => {
    mockDb.campaign.findMany.mockResolvedValue([
      { id: "c1", name: "Halloween 2026", status: "active", _count: { products: 3 } },
    ]);
    mockDb.campaign.count.mockResolvedValue(1);

    const res = await campaignsGET(new NextRequest("http://localhost/api/campaigns"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.campaigns).toHaveLength(1);
    expect(data.campaigns[0].productCount).toBe(3);
  });
});

describe("POST /api/campaigns", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("nombre vacío → 400", async () => {
    const res = await campaignsPOST(new NextRequest("http://localhost/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "" }),
    }));
    expect(res.status).toBe(400);
  });

  it("crea campaña correctamente", async () => {
    mockDb.campaign.create.mockResolvedValue({
      id: "c-new", name: "Navidad", _count: { products: 0 },
    });

    const res = await campaignsPOST(new NextRequest("http://localhost/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Navidad", season: "navidad" }),
    }));
    expect(res.status).toBe(201);
  });
});

describe("GET /api/campaigns/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "c1" }) };

  it("no encontrada → 404", async () => {
    mockDb.campaign.findUnique.mockResolvedValue(null);
    const res = await campaignDetailGET(new NextRequest("http://localhost/api/campaigns/c1"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle con productos", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({
      id: "c1", name: "Halloween", products: [{ id: "cp1", productId: "p1", createdAt: new Date() }],
      createdBy: { id: "u1", name: "Admin" },
    });
    mockDb.product.findMany.mockResolvedValue([
      { id: "p1", title: "Disfraz", price: 100, salePrice: null, category: "Disfraces", images: [] },
    ]);

    const res = await campaignDetailGET(new NextRequest("http://localhost/api/campaigns/c1"), ctx);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.productCount).toBe(1);
  });
});

describe("PUT /api/campaigns/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "c1" }) };

  it("no encontrada → 404", async () => {
    mockDb.campaign.findUnique.mockResolvedValue(null);
    const res = await campaignDetailPUT(new NextRequest("http://localhost/api/campaigns/c1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Updated" }),
    }), ctx);
    expect(res.status).toBe(404);
  });

  it("actualiza correctamente", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({ id: "c1" });
    mockDb.campaign.update.mockResolvedValue({
      id: "c1", name: "Updated", _count: { products: 0 },
    });

    const res = await campaignDetailPUT(new NextRequest("http://localhost/api/campaigns/c1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "completed" }),
    }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/campaigns/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "c1" }) };

  it("no encontrada → 404", async () => {
    mockDb.campaign.findUnique.mockResolvedValue(null);
    const res = await campaignDetailDELETE(new NextRequest("http://localhost/api/campaigns/c1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(404);
  });

  it("elimina correctamente", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({ id: "c1" });
    mockDb.campaign.delete.mockResolvedValue({});
    const res = await campaignDetailDELETE(new NextRequest("http://localhost/api/campaigns/c1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
  });
});

// ─── Promotions ─────────────────────────────────────────────────────────────

describe("GET /api/promotions", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await promotionsGET(new NextRequest("http://localhost/api/promotions"));
    expect(res.status).toBe(401);
  });

  it("retorna promociones paginadas", async () => {
    mockDb.promotion.findMany.mockResolvedValue([
      {
        id: "pr1", name: "2x1", type: "percentage", value: 50, code: "DOS",
        active: true, startsAt: new Date("2026-01-01"), expiresAt: null,
        maxUses: null, uses: 0, _count: { products: 0 },
      },
    ]);
    mockDb.promotion.count.mockResolvedValue(1);

    const res = await promotionsGET(new NextRequest("http://localhost/api/promotions"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.promotions).toHaveLength(1);
    expect(data.promotions[0].status).toBe("active");
  });
});

describe("POST /api/promotions", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin nombre → 400", async () => {
    const res = await promotionsPOST(new NextRequest("http://localhost/api/promotions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", type: "percentage", value: 10 }),
    }));
    expect(res.status).toBe(400);
  });

  it("porcentaje > 100 → 400", async () => {
    const res = await promotionsPOST(new NextRequest("http://localhost/api/promotions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Over", type: "percentage", value: 150 }),
    }));
    expect(res.status).toBe(400);
  });

  it("crea promoción correctamente", async () => {
    mockDb.promotion.findUnique.mockResolvedValue(null); // code check
    mockDb.promotion.create.mockResolvedValue({
      id: "pr-new", name: "10% off", code: "DIEZ",
      _count: { products: 0 },
    });

    const res = await promotionsPOST(new NextRequest("http://localhost/api/promotions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "10% off", type: "percentage", value: 10, code: "DIEZ",
      }),
    }));
    expect(res.status).toBe(201);
  });

  it("código duplicado → 409", async () => {
    mockDb.promotion.findUnique.mockResolvedValue({ id: "existing" });

    const res = await promotionsPOST(new NextRequest("http://localhost/api/promotions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Dupe", type: "fixed", value: 50, code: "TAKEN",
      }),
    }));
    expect(res.status).toBe(409);
  });
});

describe("GET /api/promotions/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "pr1" }) };

  it("no encontrada → 404", async () => {
    mockDb.promotion.findUnique.mockResolvedValue(null);
    const res = await promotionDetailGET(new NextRequest("http://localhost/api/promotions/pr1"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle con status computado", async () => {
    mockDb.promotion.findUnique.mockResolvedValue({
      id: "pr1", name: "Halloween", active: true,
      startsAt: new Date("2026-01-01"), expiresAt: null,
      maxUses: null, uses: 5,
      products: [], createdBy: { id: "u1", name: "Admin" },
    });
    const res = await promotionDetailGET(new NextRequest("http://localhost/api/promotions/pr1"), ctx);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("active");
  });
});

describe("PUT /api/promotions/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "pr1" }) };

  it("no encontrada → 404", async () => {
    mockDb.promotion.findUnique.mockResolvedValue(null);
    const res = await promotionDetailPUT(new NextRequest("http://localhost/api/promotions/pr1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    }), ctx);
    expect(res.status).toBe(404);
  });

  it("actualiza correctamente", async () => {
    mockDb.promotion.findUnique.mockResolvedValue({
      id: "pr1", type: "fixed", value: 50, code: null,
    });
    mockDb.promotion.update.mockResolvedValue({
      id: "pr1", active: false, _count: { products: 0 },
    });

    const res = await promotionDetailPUT(new NextRequest("http://localhost/api/promotions/pr1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/promotions/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "pr1" }) };

  it("no encontrada → 404", async () => {
    mockDb.promotion.findUnique.mockResolvedValue(null);
    const res = await promotionDetailDELETE(new NextRequest("http://localhost/api/promotions/pr1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(404);
  });

  it("elimina correctamente", async () => {
    mockDb.promotion.findUnique.mockResolvedValue({ id: "pr1" });
    mockDb.promotion.delete.mockResolvedValue({});
    const res = await promotionDetailDELETE(new NextRequest("http://localhost/api/promotions/pr1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
  });
});

// ─── Jobs ───────────────────────────────────────────────────────────────────

describe("POST /api/jobs", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión y sin cron key → 401", async () => {
    mockUnauthenticated();
    const res = await jobsPOST(new NextRequest("http://localhost/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ worker: "all" }),
    }));
    expect(res.status).toBe(401);
  });

  it("ADMIN ejecuta worker específico", async () => {
    const res = await jobsPOST(new NextRequest("http://localhost/api/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ worker: "publish-queue" }),
    }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.results.publishQueue).toBeDefined();
  });
});

describe("GET /api/jobs", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await jobsGET();
    expect(res.status).toBe(401);
  });

  it("ADMIN obtiene lista de workers", async () => {
    const res = await jobsGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.workers).toHaveLength(5);
  });

  it("CATALOG_MANAGER → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const res = await jobsGET();
    expect(res.status).toBe(403);
  });
});

// ─── Price History ──────────────────────────────────────────────────────────

describe("GET /api/products/[id]/price-history", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/products/p1/price-history");
    const res = await priceHistoryGET(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(401);
  });

  it("producto no encontrado → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/products/p1/price-history");
    const res = await priceHistoryGET(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(404);
  });

  it("retorna historial de precios", async () => {
    mockDb.product.findUnique.mockResolvedValue({ id: "p1" });
    mockDb.priceHistory.findMany.mockResolvedValue([
      { id: "ph1", price: 100, salePrice: null, costPrice: 50, createdAt: new Date(), changedBy: { name: "Admin" } },
    ]);

    const req = new NextRequest("http://localhost/api/products/p1/price-history");
    const res = await priceHistoryGET(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].price).toBe(100);
  });
});
