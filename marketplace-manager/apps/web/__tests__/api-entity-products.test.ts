/**
 * Tests para:
 * - POST/DELETE /api/campaigns/[id]/products
 * - POST/DELETE /api/promotions/[id]/products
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
  campaign: { findUnique: vi.fn() },
  campaignProduct: {
    findMany: vi.fn(),
    createMany: vi.fn(),
    count: vi.fn(),
    deleteMany: vi.fn(),
  },
  promotion: { findUnique: vi.fn() },
  promotionProduct: {
    findMany: vi.fn(),
    createMany: vi.fn(),
    count: vi.fn(),
    deleteMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { POST: campaignProductsPOST, DELETE: campaignProductsDELETE } =
  await import("../app/api/campaigns/[id]/products/route");
const { POST: promotionProductsPOST, DELETE: promotionProductsDELETE } =
  await import("../app/api/promotions/[id]/products/route");

const makeCtx = (id: string) => ({ params: Promise.resolve({ id }) });

// ─── Campaigns/[id]/products ───────────────────────────────────────────────

describe("POST /api/campaigns/[id]/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/campaigns/c1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: ["p1"] }),
    });
    const res = await campaignProductsPOST(req, makeCtx("c1"));
    expect(res.status).toBe(401);
  });

  it("campaña no existe → 404", async () => {
    mockDb.campaign.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/campaigns/c1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: ["p1"] }),
    });
    const res = await campaignProductsPOST(req, makeCtx("c1"));
    expect(res.status).toBe(404);
  });

  it("agrega productos con deduplicación", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({ id: "c1" });
    mockDb.campaignProduct.findMany.mockResolvedValue([
      { productId: "p1" },
    ]);
    mockDb.campaignProduct.createMany.mockResolvedValue({ count: 1 });
    mockDb.campaignProduct.count.mockResolvedValue(2);

    const req = new NextRequest("http://localhost/api/campaigns/c1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: ["p1", "p2"] }),
    });
    const res = await campaignProductsPOST(req, makeCtx("c1"));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.added).toBe(1); // p1 ya existía, solo p2 es nuevo
    expect(data.totalProducts).toBe(2);
    // Solo se creó p2
    expect(mockDb.campaignProduct.createMany).toHaveBeenCalledWith({
      data: [{ campaignId: "c1", productId: "p2" }],
    });
  });

  it("productIds vacío → 400", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({ id: "c1" });
    const req = new NextRequest("http://localhost/api/campaigns/c1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: [] }),
    });
    const res = await campaignProductsPOST(req, makeCtx("c1"));
    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/campaigns/[id]/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest(
      "http://localhost/api/campaigns/c1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await campaignProductsDELETE(req, makeCtx("c1"));
    expect(res.status).toBe(401);
  });

  it("sin productId → 400", async () => {
    const req = new NextRequest(
      "http://localhost/api/campaigns/c1/products",
      { method: "DELETE" }
    );
    const res = await campaignProductsDELETE(req, makeCtx("c1"));
    expect(res.status).toBe(400);
  });

  it("campaña no existe → 404", async () => {
    mockDb.campaign.findUnique.mockResolvedValue(null);
    const req = new NextRequest(
      "http://localhost/api/campaigns/c1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await campaignProductsDELETE(req, makeCtx("c1"));
    expect(res.status).toBe(404);
  });

  it("producto no asociado → 404", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({ id: "c1" });
    mockDb.campaignProduct.deleteMany.mockResolvedValue({ count: 0 });
    const req = new NextRequest(
      "http://localhost/api/campaigns/c1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await campaignProductsDELETE(req, makeCtx("c1"));
    expect(res.status).toBe(404);
  });

  it("elimina asociación correctamente", async () => {
    mockDb.campaign.findUnique.mockResolvedValue({ id: "c1" });
    mockDb.campaignProduct.deleteMany.mockResolvedValue({ count: 1 });
    const req = new NextRequest(
      "http://localhost/api/campaigns/c1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await campaignProductsDELETE(req, makeCtx("c1"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
  });
});

// ─── Promotions/[id]/products ──────────────────────────────────────────────

describe("POST /api/promotions/[id]/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/promotions/pr1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: ["p1"] }),
    });
    const res = await promotionProductsPOST(req, makeCtx("pr1"));
    expect(res.status).toBe(401);
  });

  it("promoción no existe → 404", async () => {
    mockDb.promotion.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/promotions/pr1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: ["p1"] }),
    });
    const res = await promotionProductsPOST(req, makeCtx("pr1"));
    expect(res.status).toBe(404);
  });

  it("agrega productos con deduplicación", async () => {
    mockDb.promotion.findUnique.mockResolvedValue({ id: "pr1" });
    mockDb.promotionProduct.findMany.mockResolvedValue([]);
    mockDb.promotionProduct.createMany.mockResolvedValue({ count: 2 });
    mockDb.promotionProduct.count.mockResolvedValue(2);

    const req = new NextRequest("http://localhost/api/promotions/pr1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productIds: ["p1", "p2"] }),
    });
    const res = await promotionProductsPOST(req, makeCtx("pr1"));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.added).toBe(2);
  });
});

describe("DELETE /api/promotions/[id]/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest(
      "http://localhost/api/promotions/pr1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await promotionProductsDELETE(req, makeCtx("pr1"));
    expect(res.status).toBe(401);
  });

  it("sin productId → 400", async () => {
    const req = new NextRequest(
      "http://localhost/api/promotions/pr1/products",
      { method: "DELETE" }
    );
    const res = await promotionProductsDELETE(req, makeCtx("pr1"));
    expect(res.status).toBe(400);
  });

  it("promoción no existe → 404", async () => {
    mockDb.promotion.findUnique.mockResolvedValue(null);
    const req = new NextRequest(
      "http://localhost/api/promotions/pr1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await promotionProductsDELETE(req, makeCtx("pr1"));
    expect(res.status).toBe(404);
  });

  it("elimina asociación correctamente", async () => {
    mockDb.promotion.findUnique.mockResolvedValue({ id: "pr1" });
    mockDb.promotionProduct.deleteMany.mockResolvedValue({ count: 1 });
    const req = new NextRequest(
      "http://localhost/api/promotions/pr1/products?productId=p1",
      { method: "DELETE" }
    );
    const res = await promotionProductsDELETE(req, makeCtx("pr1"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
  });
});
