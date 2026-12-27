/**
 * Tests para:
 * - GET /api/reports        — datos agregados del dashboard
 * - GET /api/reports/export — exportar pedidos como CSV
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
  order: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  orderItem: {
    findMany: vi.fn(),
  },
  product: {
    findMany: vi.fn(),
    aggregate: vi.fn(),
  },
  listing: {
    findMany: vi.fn(),
  },
  channelCommission: {
    findMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: reportsGET } = await import("../app/api/reports/route");
const { GET: exportGET } = await import("../app/api/reports/export/route");

// ─── GET /api/reports ───────────────────────────────────────────────────────

describe("GET /api/reports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/reports");
    const res = await reportsGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna métricas de ventas y rentabilidad", async () => {
    // Current period orders
    mockDb.order.findMany
      .mockResolvedValueOnce([
        {
          status: "delivered",
          paymentStatus: "paid",
          total: 500,
          amountPaid: 500,
          createdAt: new Date(),
        },
      ])
      // Delivered orders for revenueByDay
      .mockResolvedValueOnce([
        { createdAt: new Date(), amountPaid: 500 },
      ])
      // Delivered order IDs for topProducts
      .mockResolvedValueOnce([{ id: "o1" }])
      // Customer orders
      .mockResolvedValueOnce([
        {
          customerId: "c1",
          amountPaid: 500,
          customer: { name: "Juan" },
        },
      ])
      // Previous period orders
      .mockResolvedValueOnce([
        { status: "delivered", amountPaid: 300 },
      ]);

    // Order items for top products
    mockDb.orderItem.findMany
      .mockResolvedValueOnce([
        { title: "Disfraz Bruja", productId: "p1", quantity: 2, subtotal: 500 },
      ])
      // Delivered items for profitability
      .mockResolvedValueOnce([
        { productId: "p1", unitPrice: 250, quantity: 2, subtotal: 500 },
      ]);

    // Products with cost
    mockDb.product.findMany
      .mockResolvedValueOnce([
        { id: "p1", costPrice: 100, title: "Disfraz Bruja" },
      ])
      // Inventory
      .mockResolvedValueOnce([
        { costPrice: 100, stock: 10 },
      ]);

    mockDb.product.aggregate.mockResolvedValue({ _sum: { stock: 10 } });
    mockDb.listing.findMany.mockResolvedValue([]);
    mockDb.channelCommission.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost/api/reports?period=30");
    const res = await reportsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.totalRevenue).toBe(500);
    expect(data.totalOrders).toBe(1);
    expect(data.deliveredOrders).toBe(1);
    expect(data.topProducts).toBeDefined();
    expect(data.comparison).toBeDefined();
    expect(data.profitability).toBeDefined();
    expect(data.profitability.grossProfit).toBeDefined();
  });

  it("custom period sin from/to → 500", async () => {
    const req = new NextRequest(
      "http://localhost/api/reports?period=custom"
    );
    const res = await reportsGET(req);
    expect(res.status).toBe(500);
  });
});

// ─── GET /api/reports/export ────────────────────────────────────────────────

describe("GET /api/reports/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/reports/export");
    const res = await exportGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna CSV con headers y datos", async () => {
    mockDb.order.findMany.mockResolvedValue([
      {
        orderNumber: "ORD-0001",
        subtotal: 200,
        discount: 0,
        total: 200,
        amountPaid: 200,
        status: "delivered",
        paymentStatus: "paid",
        createdAt: new Date("2026-12-15"),
        customer: { name: "Juan" },
        items: [{ title: "Disfraz", quantity: 2 }],
      },
    ]);

    const req = new NextRequest(
      "http://localhost/api/reports/export?period=30"
    );
    const res = await exportGET(req);
    expect(res.status).toBe(200);

    const text = await res.text();
    expect(text).toContain("# Orden");
    expect(text).toContain("ORD-0001");
    expect(text).toContain("Juan");
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain("attachment");
  });

  it("CSV vacío sin pedidos", async () => {
    mockDb.order.findMany.mockResolvedValue([]);

    const req = new NextRequest(
      "http://localhost/api/reports/export?period=7"
    );
    const res = await exportGET(req);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("# Orden"); // header present
    const lines = text.trim().split("\n");
    expect(lines.length).toBe(1); // only header + BOM
  });
});
