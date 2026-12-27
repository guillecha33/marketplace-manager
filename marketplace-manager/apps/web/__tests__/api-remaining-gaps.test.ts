/**
 * Tests para rutas API restantes sin cobertura:
 * - GET/POST /api/purchase-orders
 * - GET/PUT/DELETE /api/purchase-orders/[id]
 * - POST /api/purchase-orders/[id]/receive
 * - GET/PUT /api/returns/[id]
 * - GET/PUT/DELETE /api/suppliers/[id]
 * - PATCH/DELETE /api/publish-queue/[id]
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
  purchaseOrder: { findUnique: vi.fn(), update: vi.fn() },
  purchaseOrderItem: { update: vi.fn(), findMany: vi.fn() },
  product: { findUnique: vi.fn(), update: vi.fn() },
  inventoryMovement: { create: vi.fn() },
  return: { findUnique: vi.fn(), update: vi.fn() },
};

const mockDb = {
  purchaseOrder: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  purchaseOrderItem: {
    findMany: vi.fn(),
    update: vi.fn(),
  },
  supplier: {
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  return: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  product: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  inventoryMovement: {
    create: vi.fn(),
  },
  publishQueue: {
    findUnique: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
  },
  $transaction: vi.fn((fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: poListGET, POST: poListPOST } = await import(
  "../app/api/purchase-orders/route"
);
const {
  GET: poDetailGET,
  PUT: poDetailPUT,
  DELETE: poDetailDELETE,
} = await import("../app/api/purchase-orders/[id]/route");
const { POST: poReceivePOST } = await import(
  "../app/api/purchase-orders/[id]/receive/route"
);
const { GET: returnDetailGET, PUT: returnDetailPUT } = await import(
  "../app/api/returns/[id]/route"
);
const {
  GET: supplierDetailGET,
  PUT: supplierDetailPUT,
  DELETE: supplierDetailDELETE,
} = await import("../app/api/suppliers/[id]/route");
const { PATCH: queuePATCH, DELETE: queueDELETE } = await import(
  "../app/api/publish-queue/[id]/route"
);

// ─── Purchase Orders ────────────────────────────────────────────────────────

describe("GET /api/purchase-orders", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await poListGET(new NextRequest("http://localhost/api/purchase-orders"));
    expect(res.status).toBe(401);
  });

  it("retorna lista", async () => {
    mockDb.purchaseOrder.findMany.mockResolvedValue([
      { id: "po1", orderNumber: "PO-0001", supplier: { name: "Prov1" }, _count: { items: 2 } },
    ]);
    const res = await poListGET(new NextRequest("http://localhost/api/purchase-orders"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
  });
});

describe("POST /api/purchase-orders", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin items → 400", async () => {
    const res = await poListPOST(new NextRequest("http://localhost/api/purchase-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supplierId: "s1", items: [] }),
    }));
    expect(res.status).toBe(400);
  });

  it("crea orden correctamente", async () => {
    mockDb.purchaseOrder.findFirst.mockResolvedValue(null);
    mockDb.purchaseOrder.create.mockResolvedValue({
      id: "po-new", orderNumber: "PO-0001", items: [], supplier: { name: "Test" },
    });

    const res = await poListPOST(new NextRequest("http://localhost/api/purchase-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: "s1",
        items: [{ quantity: 10, unitCost: 50, description: "Disfraz Bruja" }],
      }),
    }));
    expect(res.status).toBe(201);
  });
});

describe("GET /api/purchase-orders/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "po1" }) };

  it("no encontrada → 404", async () => {
    mockDb.purchaseOrder.findUnique.mockResolvedValue(null);
    const res = await poDetailGET(new NextRequest("http://localhost/api/purchase-orders/po1"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle", async () => {
    mockDb.purchaseOrder.findUnique.mockResolvedValue({
      id: "po1", orderNumber: "PO-0001", items: [], supplier: {}, createdBy: { name: "Admin" },
    });
    const res = await poDetailGET(new NextRequest("http://localhost/api/purchase-orders/po1"), ctx);
    expect(res.status).toBe(200);
  });
});

describe("PUT /api/purchase-orders/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "po1" }) };

  it("actualiza status", async () => {
    mockDb.purchaseOrder.update.mockResolvedValue({
      id: "po1", status: "ordered", supplier: {}, items: [],
    });
    const res = await poDetailPUT(new NextRequest("http://localhost/api/purchase-orders/po1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ordered" }),
    }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/purchase-orders/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "po1" }) };

  it("elimina correctamente", async () => {
    mockDb.purchaseOrder.delete.mockResolvedValue({});
    const res = await poDetailDELETE(new NextRequest("http://localhost/api/purchase-orders/po1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("POST /api/purchase-orders/[id]/receive", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "po1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await poReceivePOST(new NextRequest("http://localhost/api/purchase-orders/po1/receive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [] }),
    }), ctx);
    expect(res.status).toBe(401);
  });

  it("orden no encontrada → 404", async () => {
    mockTx.purchaseOrder.findUnique.mockResolvedValue(null);
    const res = await poReceivePOST(new NextRequest("http://localhost/api/purchase-orders/po1/receive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ itemId: "i1", receivedQty: 5 }] }),
    }), ctx);
    expect(res.status).toBe(404);
  });

  it("recibe mercancía y actualiza stock", async () => {
    mockTx.purchaseOrder.findUnique.mockResolvedValue({
      id: "po1", orderNumber: "PO-0001", status: "ordered",
      items: [{ id: "i1", productId: "p1", quantity: 10, receivedQty: 0 }],
    });
    mockTx.purchaseOrderItem.update.mockResolvedValue({});
    mockTx.product.findUnique.mockResolvedValue({ stock: 5 });
    mockTx.product.update.mockResolvedValue({});
    mockTx.inventoryMovement.create.mockResolvedValue({});
    mockTx.purchaseOrderItem.findMany.mockResolvedValue([
      { quantity: 10, receivedQty: 10 },
    ]);
    mockTx.purchaseOrder.update.mockResolvedValue({});

    const res = await poReceivePOST(new NextRequest("http://localhost/api/purchase-orders/po1/receive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ itemId: "i1", receivedQty: 10 }] }),
    }), ctx);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stockUpdates).toBe(1);
    expect(data.status).toBe("received");
  });
});

// ─── Returns [id] ───────────────────────────────────────────────────────────

describe("GET /api/returns/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "r1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await returnDetailGET(new NextRequest("http://localhost/api/returns/r1"), ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrada → 404", async () => {
    mockDb.return.findUnique.mockResolvedValue(null);
    const res = await returnDetailGET(new NextRequest("http://localhost/api/returns/r1"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle", async () => {
    mockDb.return.findUnique.mockResolvedValue({
      id: "r1", status: "pending", order: { orderNumber: "ORD-0001", total: 200 },
      createdBy: { name: "Admin" },
    });
    const res = await returnDetailGET(new NextRequest("http://localhost/api/returns/r1"), ctx);
    expect(res.status).toBe(200);
  });
});

describe("PUT /api/returns/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "r1" }) };

  it("no encontrada → 404", async () => {
    mockDb.return.findUnique.mockResolvedValue(null);
    const res = await returnDetailPUT(new NextRequest("http://localhost/api/returns/r1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    }), ctx);
    expect(res.status).toBe(404);
  });

  it("aprueba y devuelve stock", async () => {
    mockDb.return.findUnique.mockResolvedValue({
      id: "r1", productId: "p1", stockReturned: false,
    });
    mockTx.product.findUnique.mockResolvedValue({ stock: 5 });
    mockTx.product.update.mockResolvedValue({});
    mockTx.inventoryMovement.create.mockResolvedValue({});
    mockDb.return.update.mockResolvedValue({
      id: "r1", status: "approved", stockReturned: true,
      order: { orderNumber: "ORD-0001" },
    });

    const res = await returnDetailPUT(new NextRequest("http://localhost/api/returns/r1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved", stockReturned: true }),
    }), ctx);
    expect(res.status).toBe(200);
    expect(mockTx.inventoryMovement.create).toHaveBeenCalled();
  });
});

// ─── Suppliers [id] ─────────────────────────────────────────────────────────

describe("GET /api/suppliers/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "s1" }) };

  it("no encontrado → 404", async () => {
    mockDb.supplier.findUnique.mockResolvedValue(null);
    const res = await supplierDetailGET(new NextRequest("http://localhost/api/suppliers/s1"), ctx);
    expect(res.status).toBe(404);
  });

  it("retorna proveedor con órdenes", async () => {
    mockDb.supplier.findUnique.mockResolvedValue({
      id: "s1", name: "Proveedor Test", purchaseOrders: [],
    });
    const res = await supplierDetailGET(new NextRequest("http://localhost/api/suppliers/s1"), ctx);
    expect(res.status).toBe(200);
  });
});

describe("PUT /api/suppliers/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "s1" }) };

  it("actualiza nombre", async () => {
    mockDb.supplier.update.mockResolvedValue({ id: "s1", name: "Nuevo Nombre" });
    const res = await supplierDetailPUT(new NextRequest("http://localhost/api/suppliers/s1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nuevo Nombre" }),
    }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/suppliers/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "s1" }) };

  it("elimina correctamente", async () => {
    mockDb.supplier.delete.mockResolvedValue({});
    const res = await supplierDetailDELETE(new NextRequest("http://localhost/api/suppliers/s1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
  });
});

// ─── Publish Queue [id] ─────────────────────────────────────────────────────

describe("PATCH /api/publish-queue/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "q1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await queuePATCH(new NextRequest("http://localhost/api/publish-queue/q1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    }), ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.publishQueue.findUnique.mockResolvedValue(null);
    const res = await queuePATCH(new NextRequest("http://localhost/api/publish-queue/q1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    }), ctx);
    expect(res.status).toBe(404);
  });

  it("actualiza estado", async () => {
    mockDb.publishQueue.findUnique.mockResolvedValue({ id: "q1" });
    mockDb.publishQueue.update.mockResolvedValue({ id: "q1", status: "cancelled" });

    const res = await queuePATCH(new NextRequest("http://localhost/api/publish-queue/q1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/publish-queue/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });
  const ctx = { params: Promise.resolve({ id: "q1" }) };

  it("no encontrado → 404", async () => {
    mockDb.publishQueue.deleteMany.mockResolvedValue({ count: 0 });
    const res = await queueDELETE(new NextRequest("http://localhost/api/publish-queue/q1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(404);
  });

  it("elimina correctamente", async () => {
    mockDb.publishQueue.deleteMany.mockResolvedValue({ count: 1 });
    const res = await queueDELETE(new NextRequest("http://localhost/api/publish-queue/q1", { method: "DELETE" }), ctx);
    expect(res.status).toBe(200);
  });
});
