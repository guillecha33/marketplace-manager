/**
 * Tests para:
 * - GET  /api/orders       — listar pedidos con filtros y paginación
 * - POST /api/orders       — crear pedido
 * - GET  /api/orders/[id]  — detalle
 * - PUT  /api/orders/[id]  — actualizar estado/pago
 * - DELETE /api/orders/[id] — eliminar pedido
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

vi.mock("@/lib/notifications", () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
}));

const mockDb = {
  order: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  customer: {
    create: vi.fn(),
  },
  orderItem: {
    findMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: ordersGET, POST: ordersPOST } = await import(
  "../app/api/orders/route"
);
const {
  GET: orderDetailGET,
  PUT: orderDetailPUT,
  DELETE: orderDetailDELETE,
} = await import("../app/api/orders/[id]/route");

// ─── GET /api/orders ────────────────────────────────────────────────────────

describe("GET /api/orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/orders");
    const res = await ordersGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna pedidos con paginación", async () => {
    mockDb.order.findMany.mockResolvedValue([
      {
        id: "o1",
        orderNumber: "ORD-0001",
        total: 200,
        status: "pending",
        createdAt: new Date(),
        customer: { id: "c1", name: "Juan", phone: "555" },
        _count: { items: 2 },
      },
    ]);
    mockDb.order.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/orders?page=1&limit=20");
    const res = await ordersGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.orders).toHaveLength(1);
    expect(data.total).toBe(1);
    expect(data.orders[0].itemCount).toBe(2);
  });

  it("filtro por status", async () => {
    mockDb.order.findMany.mockResolvedValue([]);
    mockDb.order.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/orders?status=delivered"
    );
    await ordersGET(req);
    expect(mockDb.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: "delivered" }),
      })
    );
  });

  it("filtro por paymentStatus", async () => {
    mockDb.order.findMany.mockResolvedValue([]);
    mockDb.order.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/orders?paymentStatus=unpaid"
    );
    await ordersGET(req);
    expect(mockDb.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ paymentStatus: "unpaid" }),
      })
    );
  });

  it("búsqueda por texto", async () => {
    mockDb.order.findMany.mockResolvedValue([]);
    mockDb.order.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/orders?search=ORD-0001"
    );
    await ordersGET(req);
    const where = mockDb.order.findMany.mock.calls[0][0].where;
    expect(where.OR).toBeDefined();
  });
});

// ─── POST /api/orders ───────────────────────────────────────────────────────

describe("POST /api/orders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ title: "X", unitPrice: 10, quantity: 1 }] }),
    });
    const res = await ordersPOST(req);
    expect(res.status).toBe(401);
  });

  it("body inválido → 400", async () => {
    const req = new NextRequest("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [] }), // min 1
    });
    const res = await ordersPOST(req);
    expect(res.status).toBe(400);
  });

  it("crea pedido con items", async () => {
    mockDb.order.count.mockResolvedValue(5);
    mockDb.order.create.mockResolvedValue({
      id: "o-new",
      orderNumber: "ORD-0006",
      total: 150,
      items: [{ title: "Disfraz", quantity: 1, subtotal: 150 }],
      customer: null,
    });

    const req = new NextRequest("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ title: "Disfraz", unitPrice: 150, quantity: 1 }],
      }),
    });
    const res = await ordersPOST(req);
    expect(res.status).toBe(201);
    expect(mockDb.order.create).toHaveBeenCalled();
  });

  it("crea cliente automáticamente si se pasa customerName", async () => {
    mockDb.order.count.mockResolvedValue(0);
    mockDb.customer.create.mockResolvedValue({ id: "c-auto" });
    mockDb.order.create.mockResolvedValue({
      id: "o-new",
      orderNumber: "ORD-0001",
      total: 100,
      items: [],
      customer: { id: "c-auto", name: "María" },
    });

    const req = new NextRequest("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: "María",
        customerPhone: "555-1234",
        items: [{ title: "Bruja", unitPrice: 100, quantity: 1 }],
      }),
    });
    const res = await ordersPOST(req);
    expect(res.status).toBe(201);
    expect(mockDb.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: "María" }),
      })
    );
  });

  it("calcula descuento y paymentStatus=partial", async () => {
    mockDb.order.count.mockResolvedValue(0);
    mockDb.order.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => {
      return Promise.resolve({
        id: "o-new",
        orderNumber: data.orderNumber,
        total: data.total,
        discount: data.discount,
        amountPaid: data.amountPaid,
        paymentStatus: data.paymentStatus,
        items: [],
        customer: null,
      });
    });

    const req = new NextRequest("http://localhost/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ title: "Disfraz", unitPrice: 200, quantity: 1 }],
        discount: 50,
        amountPaid: 100,
      }),
    });
    const res = await ordersPOST(req);
    expect(res.status).toBe(201);
    const createCall = mockDb.order.create.mock.calls[0][0].data;
    expect(createCall.total).toBe(150); // 200 - 50
    expect(createCall.paymentStatus).toBe("partial"); // 100 < 150
  });
});

// ─── GET /api/orders/[id] ──────────────────────────────────────────────────

describe("GET /api/orders/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "o1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/orders/o1");
    const res = await orderDetailGET(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.order.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/orders/o1");
    const res = await orderDetailGET(req, ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle completo", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      orderNumber: "ORD-0001",
      total: 100,
      items: [{ title: "X", quantity: 1 }],
      customer: { name: "Juan" },
      createdBy: { id: "u1", name: "Admin" },
    });
    const req = new NextRequest("http://localhost/api/orders/o1");
    const res = await orderDetailGET(req, ctx);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.orderNumber).toBe("ORD-0001");
  });
});

// ─── PUT /api/orders/[id] ──────────────────────────────────────────────────

describe("PUT /api/orders/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "o1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "delivered" }),
    });
    const res = await orderDetailPUT(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.order.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "delivered" }),
    });
    const res = await orderDetailPUT(req, ctx);
    expect(res.status).toBe(404);
  });

  it("status inválido → 400", async () => {
    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "invalid_status" }),
    });
    const res = await orderDetailPUT(req, ctx);
    expect(res.status).toBe(400);
  });

  it("actualiza status correctamente", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      total: 200,
      subtotal: 200,
      discount: 0,
    });
    mockDb.order.update.mockResolvedValue({
      id: "o1",
      status: "delivered",
      items: [],
      customer: null,
      createdBy: null,
    });

    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "delivered" }),
    });
    const res = await orderDetailPUT(req, ctx);
    expect(res.status).toBe(200);
    expect(mockDb.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "delivered" }),
      })
    );
  });

  it("recalcula total al cambiar descuento", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      total: 200,
      subtotal: 250,
      discount: 50,
      amountPaid: 100,
    });
    mockDb.order.update.mockResolvedValue({
      id: "o1",
      total: 150,
      items: [],
      customer: null,
      createdBy: null,
    });

    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ discount: 100 }),
    });
    const res = await orderDetailPUT(req, ctx);
    expect(res.status).toBe(200);
    const data = mockDb.order.update.mock.calls[0][0].data;
    expect(data.total).toBe(150); // 250 - 100
  });

  it("recalcula paymentStatus al cambiar amountPaid", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      total: 200,
      subtotal: 200,
      discount: 0,
    });
    mockDb.order.update.mockResolvedValue({
      id: "o1",
      items: [],
      customer: null,
      createdBy: null,
    });

    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amountPaid: 200 }),
    });
    await orderDetailPUT(req, ctx);
    const data = mockDb.order.update.mock.calls[0][0].data;
    expect(data.paymentStatus).toBe("paid");
  });
});

// ─── DELETE /api/orders/[id] ───────────────────────────────────────────────

describe("DELETE /api/orders/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "o1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "DELETE",
    });
    const res = await orderDetailDELETE(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.order.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "DELETE",
    });
    const res = await orderDetailDELETE(req, ctx);
    expect(res.status).toBe(404);
  });

  it("pedido entregado → 400 (no eliminable)", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      status: "delivered",
    });
    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "DELETE",
    });
    const res = await orderDetailDELETE(req, ctx);
    expect(res.status).toBe(400);
  });

  it("pedido pendiente → eliminado", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      status: "pending",
    });
    mockDb.order.delete.mockResolvedValue({});

    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "DELETE",
    });
    const res = await orderDetailDELETE(req, ctx);
    expect(res.status).toBe(200);
    expect(mockDb.order.delete).toHaveBeenCalledWith({ where: { id: "o1" } });
  });

  it("pedido cancelado → eliminado", async () => {
    mockDb.order.findUnique.mockResolvedValue({
      id: "o1",
      status: "cancelled",
    });
    mockDb.order.delete.mockResolvedValue({});

    const req = new NextRequest("http://localhost/api/orders/o1", {
      method: "DELETE",
    });
    const res = await orderDetailDELETE(req, ctx);
    expect(res.status).toBe(200);
  });
});
