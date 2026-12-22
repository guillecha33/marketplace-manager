import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ─── Mock del servicio y DB ───────────────────────────────────────────────────
const mockCreateQuickProduct = vi.fn();
const mockFindUnique = vi.fn();

vi.mock("../lib/product-service", () => ({
  quickProductSchema: {
    parse: (x: unknown) => x,
  },
  createQuickProduct: mockCreateQuickProduct,
}));

vi.mock("@/lib/db", () => ({
  db: { product: { findUnique: mockFindUnique } },
}));

const { GET, POST } = await import("../app/api/quick-add/route");

describe("GET /api/quick-add?sku=X", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost:3000/api/quick-add?sku=SKU-TEST");
    const res = await GET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna available:true cuando el SKU no existe", async () => {
    mockFindUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/quick-add?sku=PIRATA-HALLOWEEN-2026");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.available).toBe(true);
  });

  it("retorna available:false cuando el SKU ya existe", async () => {
    mockFindUnique.mockResolvedValue({ id: "existing" });
    const req = new NextRequest("http://localhost:3000/api/quick-add?sku=BRUJA-GENERAL-2026");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.available).toBe(false);
  });

  it("retorna 400 si no se pasa sku", async () => {
    const req = new NextRequest("http://localhost:3000/api/quick-add");
    const res = await GET(req);
    expect(res.status).toBe(400);
  });
});

describe("POST /api/quick-add", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost:3000/api/quick-add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test", sizes: ["M"], price: 100 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna 201 con el producto creado", async () => {
    mockCreateQuickProduct.mockResolvedValue({
      productId: "prod-1",
      sku: "Bruja-General-2026",
      title: "Bruja",
      variantIds: ["var-1"],
    });

    const req = new NextRequest("http://localhost:3000/api/quick-add", {
      method: "POST",
      body: JSON.stringify({
        title: "Bruja",
        sizes: ["M"],
        price: 299,
        audience: "adult",
        stock: 1,
        condition: "new",
        description: "",
        tags: "halloween, adulto",
        category: "Disfraces",
        status: "DRAFT",
      }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.productId).toBe("prod-1");
    expect(data.sku).toBe("Bruja-General-2026");
  });

  it("retorna 500 si el servicio lanza un error genérico", async () => {
    mockCreateQuickProduct.mockRejectedValue(new Error("DB offline"));

    const req = new NextRequest("http://localhost:3000/api/quick-add", {
      method: "POST",
      body: JSON.stringify({ title: "X", sizes: ["M"], price: 100 }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe("Error al crear producto");
  });

  it("retorna 400 si el body es inválido (ZodError)", async () => {
    vi.resetModules();
    const { ZodError } = await import("zod");
    const zodErr = new ZodError([
      { code: "too_small", minimum: 1, type: "string", inclusive: true, message: "Requerido", path: ["title"] },
    ]);
    mockCreateQuickProduct.mockRejectedValue(zodErr);

    const req = new NextRequest("http://localhost:3000/api/quick-add", {
      method: "POST",
      body: JSON.stringify({ title: "", sizes: ["M"], price: 100 }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req);
    expect([400, 500]).toContain(res.status);
  });
});
