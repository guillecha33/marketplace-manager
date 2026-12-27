/**
 * Tests para:
 * - GET  /api/expenses        — listar gastos con filtros y resumen
 * - POST /api/expenses        — crear gasto
 * - GET  /api/expenses/[id]   — detalle del gasto
 * - PUT  /api/expenses/[id]   — actualizar gasto
 * - DELETE /api/expenses/[id] — eliminar gasto
 * - GET /api/expenses/summary — dashboard de gastos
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
  expense: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: expensesGET, POST: expensesPOST } = await import(
  "../app/api/expenses/route"
);
const {
  GET: expenseDetailGET,
  PUT: expenseDetailPUT,
  DELETE: expenseDetailDELETE,
} = await import("../app/api/expenses/[id]/route");
const { GET: summaryGET } = await import(
  "../app/api/expenses/summary/route"
);

// ─── GET /api/expenses ──────────────────────────────────────────────────────

describe("GET /api/expenses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/expenses");
    const res = await expensesGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna gastos con resumen", async () => {
    mockDb.expense.findMany
      .mockResolvedValueOnce([
        { id: "e1", description: "Flete", amount: 500, category: "envio", date: new Date() },
      ])
      .mockResolvedValueOnce([
        { amount: 500, category: "envio", paymentMethod: "efectivo" },
      ]);
    mockDb.expense.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/expenses");
    const res = await expensesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.expenses).toHaveLength(1);
    expect(data.summary.totalAmount).toBe(500);
    expect(data.summary.byCategory.envio).toBe(500);
  });

  it("filtro por categoría", async () => {
    mockDb.expense.findMany.mockResolvedValue([]);
    mockDb.expense.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/expenses?category=publicidad"
    );
    await expensesGET(req);
    const where = mockDb.expense.findMany.mock.calls[0][0].where;
    expect(where.category).toBe("publicidad");
  });

  it("filtro por rango de fechas", async () => {
    mockDb.expense.findMany.mockResolvedValue([]);
    mockDb.expense.count.mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/expenses?from=2026-12-01&to=2026-12-31"
    );
    await expensesGET(req);
    const where = mockDb.expense.findMany.mock.calls[0][0].where;
    expect(where.date).toBeDefined();
    expect(where.date.gte).toBeDefined();
    expect(where.date.lte).toBeDefined();
  });
});

// ─── POST /api/expenses ─────────────────────────────────────────────────────

describe("POST /api/expenses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "Test", amount: 100 }),
    });
    const res = await expensesPOST(req);
    expect(res.status).toBe(401);
  });

  it("descripción vacía → 400", async () => {
    const req = new NextRequest("http://localhost/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "", amount: 100 }),
    });
    const res = await expensesPOST(req);
    expect(res.status).toBe(400);
  });

  it("monto negativo → 400", async () => {
    const req = new NextRequest("http://localhost/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description: "Gasto", amount: -50 }),
    });
    const res = await expensesPOST(req);
    expect(res.status).toBe(400);
  });

  it("crea gasto correctamente", async () => {
    mockDb.expense.create.mockResolvedValue({
      id: "e-new",
      description: "Publicidad Facebook",
      amount: 300,
      category: "publicidad",
    });

    const req = new NextRequest("http://localhost/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "Publicidad Facebook",
        amount: 300,
        category: "publicidad",
        paymentMethod: "transferencia",
      }),
    });
    const res = await expensesPOST(req);
    expect(res.status).toBe(201);
    expect(mockDb.expense.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          description: "Publicidad Facebook",
          amount: 300,
          category: "publicidad",
        }),
      })
    );
  });

  it("categoría inválida → 400", async () => {
    const req = new NextRequest("http://localhost/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "Gasto",
        amount: 100,
        category: "inexistente",
      }),
    });
    const res = await expensesPOST(req);
    expect(res.status).toBe(400);
  });
});

// ─── GET /api/expenses/[id] ────────────────────────────────────────────────

describe("GET /api/expenses/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "e1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/expenses/e1");
    const res = await expenseDetailGET(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.expense.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/expenses/e1");
    const res = await expenseDetailGET(req, ctx);
    expect(res.status).toBe(404);
  });

  it("retorna detalle", async () => {
    mockDb.expense.findUnique.mockResolvedValue({
      id: "e1",
      description: "Flete",
      amount: 500,
      createdBy: { id: "u1", name: "Admin" },
    });
    const req = new NextRequest("http://localhost/api/expenses/e1");
    const res = await expenseDetailGET(req, ctx);
    expect(res.status).toBe(200);
  });
});

// ─── PUT /api/expenses/[id] ────────────────────────────────────────────────

describe("PUT /api/expenses/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "e1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/expenses/e1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 600 }),
    });
    const res = await expenseDetailPUT(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.expense.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/expenses/e1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 600 }),
    });
    const res = await expenseDetailPUT(req, ctx);
    expect(res.status).toBe(404);
  });

  it("actualiza parcialmente", async () => {
    mockDb.expense.findUnique.mockResolvedValue({ id: "e1" });
    mockDb.expense.update.mockResolvedValue({
      id: "e1",
      amount: 600,
      createdBy: null,
    });

    const req = new NextRequest("http://localhost/api/expenses/e1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 600, category: "envio" }),
    });
    const res = await expenseDetailPUT(req, ctx);
    expect(res.status).toBe(200);
  });
});

// ─── DELETE /api/expenses/[id] ─────────────────────────────────────────────

describe("DELETE /api/expenses/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  const ctx = { params: Promise.resolve({ id: "e1" }) };

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/expenses/e1", {
      method: "DELETE",
    });
    const res = await expenseDetailDELETE(req, ctx);
    expect(res.status).toBe(401);
  });

  it("no encontrado → 404", async () => {
    mockDb.expense.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/expenses/e1", {
      method: "DELETE",
    });
    const res = await expenseDetailDELETE(req, ctx);
    expect(res.status).toBe(404);
  });

  it("elimina correctamente", async () => {
    mockDb.expense.findUnique.mockResolvedValue({ id: "e1" });
    mockDb.expense.delete.mockResolvedValue({});

    const req = new NextRequest("http://localhost/api/expenses/e1", {
      method: "DELETE",
    });
    const res = await expenseDetailDELETE(req, ctx);
    expect(res.status).toBe(200);
    expect(mockDb.expense.delete).toHaveBeenCalledWith({
      where: { id: "e1" },
    });
  });
});

// ─── GET /api/expenses/summary ─────────────────────────────────────────────

describe("GET /api/expenses/summary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/expenses/summary");
    const res = await summaryGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna resumen con comparativa", async () => {
    mockDb.expense.findMany
      .mockResolvedValueOnce([
        { amount: 500, category: "envio", date: new Date() },
        { amount: 300, category: "publicidad", date: new Date() },
      ])
      .mockResolvedValueOnce([
        { amount: 400 },
      ]);

    const req = new NextRequest("http://localhost/api/expenses/summary");
    const res = await summaryGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.totalExpenses).toBe(800);
    expect(data.expensesByCategory).toBeDefined();
    expect(data.comparisonWithPrevPeriod).toBeDefined();
  });
});
