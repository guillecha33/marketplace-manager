/**
 * Tests para /api/editor/products
 *
 * GET  /api/editor/products — listar borradores del usuario actual
 * POST /api/editor/products — crear borrador nuevo
 *
 * Cubre:
 *   - GET retorna 200 con los borradores del usuario
 *   - GET retorna 401 sin sesión
 *   - POST crea un producto con status=draft y retorna 201
 *   - POST retorna 400 con body inválido (título vacío)
 *   - POST retorna 401 sin sesión
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
  fakeSession,
} from "./helpers/mock-auth";

// ── Mock autenticación ─────────────────────────────────────────────────────────
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ── Mock Prisma ────────────────────────────────────────────────────────────────
const mockDb = {
  product: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// Importar después de los mocks
const { GET, POST } = await import("../app/api/editor/products/route");

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeGetRequest(): NextRequest {
  return new NextRequest("http://localhost:3000/api/editor/products", {
    method: "GET",
  });
}

function makePostRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest("http://localhost:3000/api/editor/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// ── GET /api/editor/products ───────────────────────────────────────────────────

describe("GET /api/editor/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("CATALOG_MANAGER");
  });

  it("retorna 200 con los borradores del usuario", async () => {
    const fakeDrafts = [
      {
        id: "prod-1",
        title: "Disfraz de payaso",
        description: "Muy colorido",
        status: "DRAFT",
        createdAt: new Date().toISOString(),
        images: [{ id: "img-1", url: "/uploads/test.jpg", order: 0 }],
      },
    ];
    mockDb.product.findMany.mockResolvedValue(fakeDrafts);

    const res = await GET(makeGetRequest());
    expect(res.status).toBe(200);

    const data = await res.json() as { products: typeof fakeDrafts };
    expect(data.products).toHaveLength(1);
    expect(data.products[0].title).toBe("Disfraz de payaso");
  });

  it("retorna 200 con array vacío si no hay borradores", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const res = await GET(makeGetRequest());
    expect(res.status).toBe(200);

    const data = await res.json() as { products: unknown[] };
    expect(data.products).toHaveLength(0);
  });

  it("CATALOG_MANAGER obtiene todos los borradores (sin filtro createdById)", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    await GET(makeGetRequest());

    const callArgs = mockDb.product.findMany.mock.calls[0][0];
    // CATALOG_MANAGER ve todos: NO debe haber filtro por createdById
    expect(callArgs.where).not.toHaveProperty("createdById");
    expect(callArgs.where).toMatchObject({ status: "DRAFT" });
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();

    const res = await GET(makeGetRequest());
    expect(res.status).toBe(401);
  });
});

// ── POST /api/editor/products ──────────────────────────────────────────────────

describe("POST /api/editor/products", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("CATALOG_MANAGER");
  });

  it("crea un producto borrador y retorna 201", async () => {
    const fakeProduct = {
      id: "prod-nuevo",
      title: "Disfraz de princesa",
      sku: "DRAFT-123-ABCD",
      status: "DRAFT",
      createdAt: new Date().toISOString(),
    };
    mockDb.product.create.mockResolvedValue(fakeProduct);

    const res = await POST(makePostRequest({ title: "Disfraz de princesa" }));
    expect(res.status).toBe(201);

    const data = await res.json() as typeof fakeProduct;
    expect(data.title).toBe("Disfraz de princesa");
    expect(data.status).toBe("DRAFT");
  });

  it("crea el producto con status=draft, price=0, category vacía", async () => {
    mockDb.product.create.mockResolvedValue({
      id: "prod-x",
      title: "Test",
      sku: "DRAFT-999",
      status: "DRAFT",
      createdAt: new Date().toISOString(),
    });

    await POST(makePostRequest({ title: "Test" }));

    expect(mockDb.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "DRAFT",
          price: 0,
          category: "",
          createdById: fakeSession.user.id,
        }),
      })
    );
  });

  it("el SKU generado empieza con DRAFT-", async () => {
    mockDb.product.create.mockResolvedValue({
      id: "prod-x",
      title: "Test",
      sku: "DRAFT-999",
      status: "DRAFT",
      createdAt: new Date().toISOString(),
    });

    await POST(makePostRequest({ title: "Test" }));

    const createCall = mockDb.product.create.mock.calls[0][0].data;
    expect(createCall.sku).toMatch(/^DRAFT-/);
  });

  it("retorna 400 con título vacío", async () => {
    const res = await POST(makePostRequest({ title: "" }));
    expect(res.status).toBe(400);
    expect(mockDb.product.create).not.toHaveBeenCalled();
  });

  it("retorna 400 sin campo title", async () => {
    const res = await POST(makePostRequest({ description: "Solo descripción" }));
    expect(res.status).toBe(400);
  });

  it("retorna 400 con título demasiado largo (>200 chars)", async () => {
    const res = await POST(makePostRequest({ title: "A".repeat(201) }));
    expect(res.status).toBe(400);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();

    const res = await POST(makePostRequest({ title: "Disfraz" }));
    expect(res.status).toBe(401);
  });
});
