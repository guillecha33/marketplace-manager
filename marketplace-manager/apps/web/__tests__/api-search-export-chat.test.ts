/**
 * Tests para:
 * - GET /api/search — búsqueda global
 * - GET /api/products/export — exportar catálogo CSV
 * - POST /api/chat — asistente IA
 * - GET /api/notifications — notificaciones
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
  product: {
    findMany: vi.fn(),
  },
  customer: {
    findMany: vi.fn(),
  },
  order: {
    findMany: vi.fn(),
  },
  notification: {
    findMany: vi.fn(),
    count: vi.fn(),
    updateMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// Mock business tools para chat
vi.mock("@/lib/ai/business-tools", () => ({
  TOOL_DEFINITIONS: [],
  executeTool: vi.fn().mockResolvedValue({ data: {}, summary: "Test result" }),
}));

const { GET: searchGET } = await import("../app/api/search/route");
const { GET: exportGET } = await import("../app/api/products/export/route");
const { GET: notificationsGET, POST: notificationsPOST } = await import("../app/api/notifications/route");
const { POST: chatPOST } = await import("../app/api/chat/route");

// ─── Search ─────────────────────────────────────────────────────────────────

describe("GET /api/search", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/search?q=test");
    const res = await searchGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("query corta → resultados vacíos", async () => {
    const req = new NextRequest("http://localhost/api/search?q=a");
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.products).toHaveLength(0);
    expect(data.customers).toHaveLength(0);
    expect(data.orders).toHaveLength(0);
  });

  it("query válida busca en 3 tablas", async () => {
    mockDb.product.findMany.mockResolvedValue([{ id: "p1", title: "Disfraz", sku: "D1", price: 100, stock: 5, status: "ACTIVE", images: [] }]);
    mockDb.customer.findMany.mockResolvedValue([]);
    mockDb.order.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost/api/search?q=disfraz");
    const res = await searchGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.products).toHaveLength(1);
    expect(data.products[0].title).toBe("Disfraz");
  });
});

// ─── Export ─────────────────────────────────────────────────────────────────

describe("GET /api/products/export", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/products/export");
    const res = await exportGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna CSV con headers", async () => {
    mockDb.product.findMany.mockResolvedValue([
      {
        sku: "SKU-1", title: "Test Product", category: "Disfraces", season: "Halloween",
        condition: "new", price: 100, salePrice: null, costPrice: 50, stock: 10,
        lowStockThreshold: 3, status: "ACTIVE", createdAt: new Date("2026-01-01"),
        variants: [{ size: "M", color: null, stock: 5 }],
        _count: { listings: 2, drafts: 1 },
      },
    ]);

    const req = new NextRequest("http://localhost/api/products/export");
    const res = await exportGET(req);
    expect(res.status).toBe(200);

    const text = await res.text();
    expect(text).toContain("SKU");
    expect(text).toContain("SKU-1");
    expect(text).toContain("Test Product");
    expect(res.headers.get("content-type")).toContain("text/csv");
  });
});

// ─── Notifications ──────────────────────────────────────────────────────────

describe("GET /api/notifications", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/notifications");
    const res = await notificationsGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna notificaciones y conteo no leídas", async () => {
    mockDb.notification.findMany.mockResolvedValue([
      { id: "n1", type: "info", title: "Test", read: false },
    ]);
    mockDb.notification.count.mockResolvedValue(1);

    const req = new NextRequest("http://localhost/api/notifications");
    const res = await notificationsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.notifications).toHaveLength(1);
    expect(data.unreadCount).toBe(1);
  });
});

describe("POST /api/notifications (mark read)", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("marca todas como leídas", async () => {
    mockDb.notification.updateMany.mockResolvedValue({ count: 3 });

    const req = new NextRequest("http://localhost/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await notificationsPOST(req);
    expect(res.status).toBe(200);
    expect(mockDb.notification.updateMany).toHaveBeenCalled();
  });

  it("marca IDs específicos como leídos", async () => {
    mockDb.notification.updateMany.mockResolvedValue({ count: 2 });

    const req = new NextRequest("http://localhost/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: ["n1", "n2"] }),
    });
    const res = await notificationsPOST(req);
    expect(res.status).toBe(200);
    expect(mockDb.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["n1", "n2"] } } })
    );
  });
});

// ─── Chat ───────────────────────────────────────────────────────────────────

describe("POST /api/chat", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hola" }),
    });
    const res = await chatPOST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("fallback sin API key responde con datos", async () => {
    // Sin ANTHROPIC_API_KEY, usa fallback
    const req = new NextRequest("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "¿cuánto vendimos esta semana?" }),
    });
    const res = await chatPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.response).toBeTruthy();
  });

  it("mensaje vacío → 400", async () => {
    const req = new NextRequest("http://localhost/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "" }),
    });
    const res = await chatPOST(req);
    expect(res.status).toBe(400);
  });
});
