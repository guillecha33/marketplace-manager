import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth } from "./helpers/mock-auth";

// ─── Mock de autenticación ────────────────────────────────────────────────────
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ─── Mock de Prisma ───────────────────────────────────────────────────────────
const mockDb = {
  product: {
    findMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// Importar después del mock
const { GET, POST } = await import("../app/api/products/route");

describe("GET /api/products", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retorna lista de productos", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { id: "1", sku: "DSF-001", title: "Bruja", price: 200, images: [], variants: [] },
    ]);

    const req = new NextRequest("http://localhost:3000/api/products");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toHaveLength(1);
    expect(data[0].sku).toBe("DSF-001");
  });

  it("pasa filtros de búsqueda a Prisma", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?search=bruja&category=Disfraces");
    await GET(req);

    const callArgs = mockDb.product.findMany.mock.calls[0][0];
    expect(JSON.stringify(callArgs.where)).toContain("bruja");
    expect(JSON.stringify(callArgs.where)).toContain("Disfraces");
  });

  it("búsqueda es case-insensitive (mode: insensitive en Prisma)", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?search=BRUJA");
    await GET(req);

    const callArgs = mockDb.product.findMany.mock.calls[0][0];
    const whereStr = JSON.stringify(callArgs.where);
    expect(whereStr).toContain("insensitive");
  });
});

describe("POST /api/products", () => {
  beforeEach(() => vi.clearAllMocks());

  it("crea producto con datos válidos", async () => {
    const created = { id: "new-id", sku: "ABC-001", title: "Disfraz", price: 300 };
    mockDb.product.create.mockResolvedValue(created);

    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "ABC-001",
        title: "Disfraz",
        price: 300,
        category: "Disfraces",
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.sku).toBe("ABC-001");
  });

  it("retorna 400 con datos inválidos", async () => {
    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "", title: "", price: -1, category: "" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("retorna 400 sin precio", async () => {
    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "X", title: "Y", category: "Z" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
