/**
 * Tests para los módulos nuevos:
 * - Suppliers (CRUD)
 * - Purchase Orders (CRUD + receive)
 * - Returns (CRUD + status updates)
 * - Channel Prices (GET + upsert)
 * - Channel Commissions (GET + PUT)
 * - Publish Queue (GET + POST)
 * - Inventory Movements (GET + POST)
 * - Quick Edit (PATCH)
 * - Chat (POST)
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
  supplier: {
    findMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  purchaseOrder: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  purchaseOrderItem: {
    findMany: vi.fn(),
    update: vi.fn(),
  },
  return: {
    findMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  channelPrice: {
    findMany: vi.fn(),
    upsert: vi.fn(),
  },
  channelCommission: {
    findMany: vi.fn(),
    update: vi.fn(),
  },
  publishQueue: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    groupBy: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
  },
  inventoryMovement: {
    findMany: vi.fn(),
    create: vi.fn(),
    count: vi.fn(),
  },
  product: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    aggregate: vi.fn(),
  },
  productAuditLog: { create: vi.fn() },
  priceHistory: { create: vi.fn() },
  orderItem: { aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 0 } }) },
  $transaction: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// --- Imports after mocks ---
const { GET: suppliersGET, POST: suppliersPOST } = await import("../app/api/suppliers/route");
const { GET: returnsGET, POST: returnsPOST } = await import("../app/api/returns/route");
const { GET: channelPricesGET, POST: channelPricesPOST } = await import("../app/api/channel-prices/route");
const { GET: channelCommissionsGET } = await import("../app/api/channel-commissions/route");
const { GET: publishQueueGET, POST: publishQueuePOST } = await import("../app/api/publish-queue/route");

// ─── Suppliers ──────────────────────────────────────────────────────────────

describe("GET /api/suppliers", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await suppliersGET();
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna lista de proveedores", async () => {
    mockDb.supplier.findMany.mockResolvedValue([
      { id: "s1", name: "Proveedor A", _count: { purchaseOrders: 2 } },
    ]);
    const res = await suppliersGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].name).toBe("Proveedor A");
  });
});

describe("POST /api/suppliers", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("crea proveedor con nombre", async () => {
    mockDb.supplier.create.mockResolvedValue({ id: "s1", name: "Test" });
    const req = new NextRequest("http://localhost/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test" }),
    });
    const res = await suppliersPOST(req);
    expect(res.status).toBe(201);
  });

  it("sin nombre → 400", async () => {
    const req = new NextRequest("http://localhost/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    const res = await suppliersPOST(req);
    expect(res.status).toBe(400);
  });
});

// ─── Returns ────────────────────────────────────────────────────────────────

describe("GET /api/returns", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/returns");
    const res = await returnsGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna lista de devoluciones", async () => {
    mockDb.return.findMany.mockResolvedValue([
      { id: "r1", type: "refund", status: "pending", reason: "defective" },
    ]);
    const req = new NextRequest("http://localhost/api/returns");
    const res = await returnsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
  });

  it("filtra por status", async () => {
    mockDb.return.findMany.mockResolvedValue([]);
    const req = new NextRequest("http://localhost/api/returns?status=approved");
    await returnsGET(req);
    expect(mockDb.return.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "approved" } })
    );
  });
});

describe("POST /api/returns", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("crea devolución", async () => {
    mockDb.return.create.mockResolvedValue({ id: "r1", type: "refund", status: "pending" });
    const req = new NextRequest("http://localhost/api/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "refund", reason: "defective", description: "Dañado", amount: 150 }),
    });
    const res = await returnsPOST(req);
    expect(res.status).toBe(201);
  });
});

// ─── Channel Prices ─────────────────────────────────────────────────────────

describe("GET /api/channel-prices", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin productId → 400", async () => {
    const req = new NextRequest("http://localhost/api/channel-prices");
    const res = await channelPricesGET(req);
    expect(res.status).toBe(400);
  });

  it("retorna precios y comisiones", async () => {
    mockDb.channelPrice.findMany.mockResolvedValue([]);
    mockDb.channelCommission.findMany.mockResolvedValue([]);
    mockDb.product.findUnique.mockResolvedValue({ price: 100, salePrice: null, costPrice: 50 });
    const req = new NextRequest("http://localhost/api/channel-prices?productId=p1");
    const res = await channelPricesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("prices");
    expect(data).toHaveProperty("commissions");
    expect(data).toHaveProperty("product");
  });
});

describe("POST /api/channel-prices", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("upsert precio por canal", async () => {
    mockDb.channelPrice.upsert.mockResolvedValue({ id: "cp1", productId: "p1", platform: "mercadolibre", price: 899 });
    const req = new NextRequest("http://localhost/api/channel-prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1", platform: "mercadolibre", price: 899 }),
    });
    const res = await channelPricesPOST(req);
    expect(res.status).toBe(201);
  });
});

// ─── Channel Commissions ────────────────────────────────────────────────────

describe("GET /api/channel-commissions", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("retorna comisiones activas", async () => {
    mockDb.channelCommission.findMany.mockResolvedValue([
      { platform: "mercadolibre", commissionPct: 13, fixedFee: 0, avgShippingCost: 95 },
    ]);
    const res = await channelCommissionsGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].commissionPct).toBe(13);
  });
});

// ─── Publish Queue ──────────────────────────────────────────────────────────

describe("GET /api/publish-queue", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/publish-queue");
    const res = await publishQueueGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna items y conteos", async () => {
    mockDb.publishQueue.findMany.mockResolvedValue([]);
    mockDb.publishQueue.count.mockResolvedValue(0);
    mockDb.publishQueue.groupBy.mockResolvedValue([]);
    const req = new NextRequest("http://localhost/api/publish-queue");
    const res = await publishQueueGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("items");
    expect(data).toHaveProperty("counts");
    expect(data).toHaveProperty("total");
    expect(data).toHaveProperty("page");
  });
});

describe("POST /api/publish-queue", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("agrega a cola", async () => {
    mockDb.product.findUnique.mockResolvedValue({ id: "p1" });
    mockDb.publishQueue.findFirst.mockResolvedValue(null);
    mockDb.publishQueue.create.mockResolvedValue({ id: "pq1", productId: "p1", platform: "facebook", status: "queued" });
    const req = new NextRequest("http://localhost/api/publish-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1", platform: "facebook" }),
    });
    const res = await publishQueuePOST(req);
    expect(res.status).toBe(201);
  });

  it("duplicado → 409", async () => {
    mockDb.product.findUnique.mockResolvedValue({ id: "p1" });
    mockDb.publishQueue.findFirst.mockResolvedValue({ id: "existing" });
    const req = new NextRequest("http://localhost/api/publish-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1", platform: "facebook" }),
    });
    const res = await publishQueuePOST(req);
    expect(res.status).toBe(409);
  });

  it("producto no existe → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/publish-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "nope", platform: "facebook" }),
    });
    const res = await publishQueuePOST(req);
    expect(res.status).toBe(404);
  });
});
