/**
 * Tests para:
 * - GET  /api/customers       — listar clientes con búsqueda y paginación
 * - POST /api/customers       — crear cliente
 * - GET  /api/customers/[id]  — detalle con métricas CRM
 * - PUT  /api/customers/[id]  — actualizar datos del cliente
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
  customer: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  return: {
    count: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: customersGET, POST: customersPOST } = await import(
  "../app/api/customers/route"
);
const { GET: customerDetailGET, PUT: customerDetailPUT } = await import(
  "../app/api/customers/[id]/route"
);

// ─── GET /api/customers ─────────────────────────────────────────────────────

describe("GET /api/customers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/customers");
    const res = await customersGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna clientes con métricas agregadas", async () => {
    mockDb.customer.findMany.mockResolvedValue([
      {
        id: "c1",
        name: "Juan",
        phone: "555",
        email: "juan@test.com",
        notes: "",
        createdAt: new Date(),
        updatedAt: new Date(),
        orders: [
          { total: 100, createdAt: new Date("2026-12-01") },
          { total: 200, createdAt: new Date("2026-12-15") },
        ],
      },
    ]);
    mockDb.customer.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/customers");
    const res = await customersGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.customers).toHaveLength(1);
    expect(data.customers[0].orderCount).toBe(2);
    expect(data.customers[0].totalSpent).toBe(300);
    expect(data.total).toBe(1);
  });

  it("búsqueda por texto filtra por nombre/phone/email", async () => {
    mockDb.customer.findMany.mockResolvedValue([]);
    mockDb.customer.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/customers?search=juan"
    );
    await customersGET(req);
    const where = mockDb.customer.findMany.mock.calls[0][0].where;
    expect(where.OR).toBeDefined();
    expect(where.OR).toHaveLength(3); // name, phone, email
  });
});

// ─── POST /api/customers ────────────────────────────────────────────────────

describe("POST /api/customers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test" }),
    });
    const res = await customersPOST(req);
    expect(res.status).toBe(401);
  });

  it("nombre vacío → 400", async () => {
    const req = new NextRequest("http://localhost/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    const res = await customersPOST(req);
    expect(res.status).toBe(400);
  });

  it("crea cliente correctamente", async () => {
    mockDb.customer.create.mockResolvedValue({
      id: "c-new",
      name: "María López",
      phone: "555-1234",
      email: "",
      notes: "",
    });

    const req = new NextRequest("http://localhost/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "María López",
        phone: "555-1234",
      }),
    });
    const res = await customersPOST(req);
    expect(res.status).toBe(201);
    expect(mockDb.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: "María López" }),
      })
    );
  });
});

// ─── GET /api/customers/[id] ───────────────────────────────────────────────

describe("GET /api/customers/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "c1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/customers/c1");
    const res = await customerDetailGET(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.customer.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/customers/c1");
    const res = await customerDetailGET(req, ctx);
    expect(res.status).toBe(404);
  });

  it("retorna cliente con métricas CRM", async () => {
    mockDb.customer.findUnique.mockResolvedValue({
      id: "c1",
      name: "Juan",
      phone: "555",
      email: "j@test.com",
      notes: "",
      orders: [
        {
          id: "o1",
          status: "delivered",
          total: 300,
          amountPaid: 300,
          createdAt: new Date("2026-12-01"),
          _count: { items: 2 },
        },
        {
          id: "o2",
          status: "pending",
          total: 100,
          amountPaid: 0,
          createdAt: new Date("2026-12-20"),
          _count: { items: 1 },
        },
      ],
    });
    mockDb.return.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/customers/c1");
    const res = await customerDetailGET(req, ctx);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.crm).toBeDefined();
    expect(data.crm.totalOrders).toBe(2);
    expect(data.crm.deliveredOrders).toBe(1);
    expect(data.crm.totalSpent).toBe(300);
    expect(data.crm.returnsCount).toBe(1);
    expect(data.crm.daysSinceLastOrder).toBeGreaterThanOrEqual(0);
  });
});

// ─── PUT /api/customers/[id] ───────────────────────────────────────────────

describe("PUT /api/customers/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "c1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/customers/c1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nuevo" }),
    });
    const res = await customerDetailPUT(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.customer.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/customers/c1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nuevo" }),
    });
    const res = await customerDetailPUT(req, ctx);
    expect(res.status).toBe(404);
  });

  it("actualiza parcialmente", async () => {
    mockDb.customer.findUnique.mockResolvedValue({ id: "c1", name: "Juan" });
    mockDb.customer.update.mockResolvedValue({
      id: "c1",
      name: "Juan Carlos",
      phone: "555",
    });

    const req = new NextRequest("http://localhost/api/customers/c1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Juan Carlos" }),
    });
    const res = await customerDetailPUT(req, ctx);
    expect(res.status).toBe(200);
    expect(mockDb.customer.update).toHaveBeenCalled();
  });
});
