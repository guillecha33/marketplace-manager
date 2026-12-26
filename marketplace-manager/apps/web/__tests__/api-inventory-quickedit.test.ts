/**
 * Tests para:
 * - GET/POST /api/products/[id]/inventory — movimientos de inventario
 * - PATCH /api/products/[id]/quick-edit — edición rápida
 * - GET /api/inventory/alerts — alertas de stock
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const mockTx = {
  product: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  inventoryMovement: {
    create: vi.fn(),
  },
  productAuditLog: {
    create: vi.fn(),
  },
  priceHistory: {
    create: vi.fn(),
  },
};

const mockDb = {
  product: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
  },
  inventoryMovement: {
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
  },
  productAuditLog: { create: vi.fn() },
  priceHistory: { create: vi.fn() },
  orderItem: { aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 0 } }) },
  $transaction: vi.fn().mockImplementation(async (fn: (tx: typeof mockTx) => Promise<unknown>) => {
    if (typeof fn === "function") return fn(mockTx);
    return [];
  }),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: inventoryGET, POST: inventoryPOST } = await import("../app/api/products/[id]/inventory/route");
const { PATCH: quickEditPATCH } = await import("../app/api/products/[id]/quick-edit/route");
const { GET: alertsGET } = await import("../app/api/inventory/alerts/route");

// ─── Inventory Movements ────────────────────────────────────────────────────

describe("GET /api/products/[id]/inventory", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/products/p1/inventory");
    const res = await inventoryGET(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("producto no encontrado → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/products/p1/inventory");
    const res = await inventoryGET(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(404);
  });

  it("retorna movimientos y stock actual", async () => {
    mockDb.product.findUnique.mockResolvedValue({ id: "p1", stock: 10, title: "Test" });
    mockDb.inventoryMovement.findMany.mockResolvedValue([
      { id: "m1", type: "in", quantity: 5, previousStock: 5, newStock: 10 },
    ]);
    mockDb.inventoryMovement.count.mockResolvedValue(1);
    mockDb.$transaction.mockResolvedValue([
      [{ id: "m1", type: "in", quantity: 5, previousStock: 5, newStock: 10 }],
      1,
    ]);
    const req = new NextRequest("http://localhost/api/products/p1/inventory");
    const res = await inventoryGET(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.currentStock).toBe(10);
  });
});

describe("POST /api/products/[id]/inventory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockTx.product.findUnique.mockResolvedValue({ stock: 5 });
    mockTx.product.update.mockResolvedValue({});
    mockTx.inventoryMovement.create.mockResolvedValue({ id: "m1", quantity: 5, previousStock: 5, newStock: 10 });
    mockTx.productAuditLog.create.mockResolvedValue({});
  });

  it("ajuste absoluto (newStock)", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newStock: 10, reason: "purchase" }),
    });
    const res = await inventoryPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(201);
  });

  it("ajuste delta (quantity)", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: -2, reason: "sale" }),
    });
    const res = await inventoryPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(201);
  });

  it("sin newStock ni quantity → 400", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "adjustment" }),
    });
    const res = await inventoryPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
  });

  it("producto no existe → 404", async () => {
    mockTx.product.findUnique.mockResolvedValue(null);
    mockDb.$transaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<unknown>) => {
      return fn(mockTx);
    });
    const req = new NextRequest("http://localhost/api/products/p1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newStock: 10 }),
    });
    const res = await inventoryPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(404);
  });
});

// ─── Quick Edit ─────────────────────────────────────────────────────────────

describe("PATCH /api/products/[id]/quick-edit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockTx.product.findUnique.mockResolvedValue({ stock: 5, price: 100, salePrice: null, costPrice: 50 });
    mockTx.product.update.mockResolvedValue({ id: "p1", stock: 10, price: 100, salePrice: null, status: "ACTIVE", title: "T" });
    mockTx.inventoryMovement.create.mockResolvedValue({});
    mockTx.priceHistory.create.mockResolvedValue({});
    mockDb.$transaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<unknown>) => {
      if (typeof fn === "function") return fn(mockTx);
      return [];
    });
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/products/p1/quick-edit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stock: 10 }),
    });
    const res = await quickEditPATCH(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("ajuste de stock → registra InventoryMovement", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/quick-edit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stock: 10 }),
    });
    const res = await quickEditPATCH(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockTx.inventoryMovement.create).toHaveBeenCalled();
  });

  it("ajuste de precio → registra PriceHistory", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/quick-edit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: 150 }),
    });
    const res = await quickEditPATCH(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockTx.priceHistory.create).toHaveBeenCalled();
  });

  it("sin campos → 400", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/quick-edit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await quickEditPATCH(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
  });
});

// ─── Inventory Alerts ───────────────────────────────────────────────────────

describe("GET /api/inventory/alerts", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await alertsGET();
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna alertas de stock", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { id: "p1", sku: "A", title: "Test", stock: 0, lowStockThreshold: 3, price: 100, costPrice: 50, images: [] },
      { id: "p2", sku: "B", title: "Test2", stock: 2, lowStockThreshold: 5, price: 200, costPrice: null, images: [] },
    ]);
    const res = await alertsGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.outOfStock).toBe(1);
    expect(data.lowStock).toBe(1);
  });
});
