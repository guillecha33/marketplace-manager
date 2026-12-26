import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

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
  productAuditLog: {
    create: vi.fn(),
  },
  priceHistory: {
    create: vi.fn(),
  },
  inventoryMovement: {
    create: vi.fn(),
  },
  orderItem: {
    aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
  },
  $transaction: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// Mock de sincronización DM (evitar llamadas reales)
vi.mock("@/lib/disfraces-mary-sync", () => ({
  syncUpdateProduct: vi.fn().mockResolvedValue(undefined),
  syncCreateProduct: vi.fn().mockResolvedValue(null),
}));

// Importar después del mock
const { GET, POST } = await import("../app/api/products/route");
const { GET: getById, PUT, DELETE } = await import("../app/api/products/[id]/route");

describe("GET /api/products", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost:3000/api/products");
    const res = await GET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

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

  it("filtro ?category= pasa mode:insensitive al where de Prisma", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?category=Disfraces");
    await GET(req);

    const { where } = mockDb.product.findMany.mock.calls[0][0];
    const whereStr = JSON.stringify(where);
    expect(whereStr).toContain("Disfraces");
    expect(whereStr).toContain("insensitive");
  });

  it("filtro ?season= pasa mode:insensitive al where de Prisma", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?season=Halloween");
    await GET(req);

    const { where } = mockDb.product.findMany.mock.calls[0][0];
    const whereStr = JSON.stringify(where);
    expect(whereStr).toContain("Halloween");
    expect(whereStr).toContain("insensitive");
  });

  it("filtro ?condition=used pasa exact match al where de Prisma", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?condition=used");
    await GET(req);

    const whereStr = JSON.stringify(mockDb.product.findMany.mock.calls[0][0].where);
    expect(whereStr).toContain('"condition":"used"');
  });

  it("condition inválido se ignora", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?condition=refurbished");
    await GET(req);

    const whereStr = JSON.stringify(mockDb.product.findMany.mock.calls[0][0].where);
    expect(whereStr).not.toContain("condition");
  });

  it("búsqueda es case-insensitive (mode: insensitive en Prisma)", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?search=BRUJA");
    await GET(req);

    const callArgs = mockDb.product.findMany.mock.calls[0][0];
    const whereStr = JSON.stringify(callArgs.where);
    expect(whereStr).toContain("insensitive");
  });

  it("por defecto excluye productos eliminados (deletedAt: null)", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products");
    await GET(req);

    const { where } = mockDb.product.findMany.mock.calls[0][0];
    const whereStr = JSON.stringify(where);
    expect(whereStr).toContain("deletedAt");
    expect(whereStr).toContain("null");
  });

  it("ADMIN con ?includeDeleted=true incluye eliminados (sin filtro deletedAt)", async () => {
    mockAuthenticatedSession("ADMIN");
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?includeDeleted=true");
    await GET(req);

    const { where } = mockDb.product.findMany.mock.calls[0][0];
    // El AND contiene un {} vacío en lugar de { deletedAt: null }
    expect(JSON.stringify(where)).not.toMatch(/"deletedAt":\s*null/);
  });

  it("CATALOG_MANAGER con ?includeDeleted=true sigue excluyendo eliminados (parámetro ignorado)", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    mockDb.product.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost:3000/api/products?includeDeleted=true");
    await GET(req);

    const { where } = mockDb.product.findMany.mock.calls[0][0];
    // Debe seguir filtrando por deletedAt: null
    expect(JSON.stringify(where)).toContain("deletedAt");
  });
});

describe("POST /api/products", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test", price: 100, status: "ACTIVE" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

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

  it("salePrice igual al precio en POST → 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "ABC", title: "T", price: 200, category: "C", salePrice: 200 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("salePrice mayor al precio en POST → 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "ABC", title: "T", price: 200, category: "C", salePrice: 250 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("season se normaliza al crear (halloween → Halloween)", async () => {
    mockDb.product.create.mockResolvedValue({ id: "new", sku: "X", title: "T", price: 100 });

    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "X", title: "T", price: 100, category: "C", season: "halloween" }),
    });
    await POST(req);

    const createCall = mockDb.product.create.mock.calls[0][0].data;
    expect(createCall.season).toBe("Halloween");
  });

  it("persiste condition=used al crear producto", async () => {
    mockDb.product.create.mockResolvedValue({ id: "new", sku: "X", title: "T", price: 100 });

    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "X", title: "T", price: 100, category: "C", condition: "used" }),
    });
    const res = await POST(req);

    expect(res.status).toBe(201);
    expect(mockDb.product.create.mock.calls[0][0].data.condition).toBe("used");
  });

  it("rechaza condition no admitido al crear producto", async () => {
    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "X", title: "T", price: 100, category: "C", condition: "refurbished" }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    expect(mockDb.product.create).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/products/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("PUT /api/products/[id]", () => {
  const currentProduct = {
    price: 300,
    salePrice: null,
    costPrice: null,
    stock: 5,
    deletedAt: null,
    disfracesMaryCopyId: null,
    status: "ACTIVE",
  };
  const updatedProduct = { id: "p1", price: 300, salePrice: null, costPrice: null, stock: 5, images: [], variants: [] };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.product.findUnique.mockResolvedValue(currentProduct);
    mockDb.product.update.mockResolvedValue(updatedProduct);
    mockDb.$transaction.mockResolvedValue([]);
  });

  it("salePrice igual al precio → 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salePrice: 300 }), // igual al precio actual (300)
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/oferta/i);
  });

  it("salePrice mayor al precio → 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salePrice: 400 }), // mayor al precio actual (300)
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
  });

  it("salePrice menor al precio → 200", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salePrice: 250 }), // menor al precio actual (300)
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
  });

  it("salePrice=null (borrar oferta) → 200", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salePrice: null }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
  });

  it("salePrice y price nuevos se validan entre sí", async () => {
    // Enviar price=200 y salePrice=200 en el mismo PUT → 400
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: 200, salePrice: 200 }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
  });

  it("costPrice se guarda correctamente → 200", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ costPrice: 150 }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ costPrice: 150 }),
      })
    );
  });

  it("cambio de precio registra historial", async () => {
    mockDb.priceHistory.create.mockResolvedValue({ id: "ph1" });

    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ price: 500 }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.priceHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: "p1",
        source: "manual",
      }),
    });
  });

  it("sin cambio de precio no registra historial", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Nuevo título" }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.priceHistory.create).not.toHaveBeenCalled();
  });

  it("cambio de stock registra inventoryMovement", async () => {
    mockDb.inventoryMovement.create.mockResolvedValue({ id: "im1" });

    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stock: 10 }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.inventoryMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: "p1",
        type: "in",
        quantity: 5,
        previousStock: 5,
        newStock: 10,
      }),
    });
  });

  it("sin cambio de stock no registra inventoryMovement", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Solo título" }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.inventoryMovement.create).not.toHaveBeenCalled();
  });

  it("POST acepta costPrice", async () => {
    mockDb.product.create.mockResolvedValue({ id: "new", sku: "X", title: "T", price: 100, costPrice: 50 });

    const req = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "TEST-COST",
        title: "Test Cost",
        price: 100,
        costPrice: 50,
        category: "General",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mockDb.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ costPrice: 50 }),
      })
    );
  });

  it("CATALOG_MANAGER no puede cambiar el SKU → 403", async () => {
mockAuthenticatedSession("CATALOG_MANAGER");

    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku: "NUEVO-SKU" }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toMatch(/SKU/i);
  });

  it("restore=true limpia deletedAt y activa el producto", async () => {
mockAuthenticatedSession("ADMIN");
    mockDb.product.findUnique.mockResolvedValue({
      ...currentProduct,
      deletedAt: new Date("2026-01-01"),
    });
    mockDb.product.update.mockResolvedValue({ ...updatedProduct, deletedAt: null, status: "ACTIVE" });

    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restore: true }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);

    const updateCall = mockDb.product.update.mock.calls[0][0].data;
    expect(updateCall.deletedAt).toBeNull();
    expect(updateCall.status).toBe("ACTIVE");
  });

  it("producto no encontrado en PUT → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost:3000/api/products/no-existe", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test" }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });

  it("season se normaliza al actualizar (halloween → Halloween)", async () => {
    mockAuthenticatedSession("ADMIN");
    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ season: "halloween" }),
    });

    await PUT(req, { params: Promise.resolve({ id: "p1" }) });

    const updateData = mockDb.product.update.mock.calls[0][0].data;
    expect(updateData.season).toBe("Halloween");
  });

  it("restore=true con status explícito usa el status proporcionado (no fuerza ACTIVE)", async () => {
    mockAuthenticatedSession("ADMIN");
    mockDb.product.findUnique.mockResolvedValue({
      ...currentProduct,
      deletedAt: new Date("2026-01-01"),
    });
    mockDb.product.update.mockResolvedValue({ ...updatedProduct, deletedAt: null, status: "PAUSED" });

    const req = new NextRequest("http://localhost:3000/api/products/p1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restore: true, status: "PAUSED" }),
    });

    await PUT(req, { params: Promise.resolve({ id: "p1" }) });

    const updateData = mockDb.product.update.mock.calls[0][0].data;
    expect(updateData.deletedAt).toBeNull();
    // status viene del body → no se sobreescribe con ACTIVE
    expect(updateData.status).toBe("PAUSED");
  });
});

describe("GET /api/products/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("retorna producto con imágenes, variantes y listings", async () => {
    const fakeProduct = {
      id: "p1", sku: "DSF-001", title: "Bruja", price: 200,
      images: [], variants: [], listings: [],
    };
    mockDb.product.findUnique.mockResolvedValue(fakeProduct);

    const req = new NextRequest("http://localhost:3000/api/products/p1");
    const res = await getById(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.sku).toBe("DSF-001");
  });

  it("producto no encontrado → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/products/no-existe");
    const res = await getById(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/products/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
  });

  it("ADMIN: borrado permanente → success:true sin softDeleted", async () => {
    mockDb.product.findUnique.mockResolvedValue({ title: "Bruja", deletedAt: null });
    mockDb.product.delete.mockResolvedValue({});
    mockDb.$transaction.mockResolvedValue([]);

mockAuthenticatedSession("ADMIN");

    const req = new NextRequest("http://localhost:3000/api/products/p1", { method: "DELETE" });
    const res = await DELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.softDeleted).toBeUndefined();
    expect(mockDb.product.delete).toHaveBeenCalledWith({ where: { id: "p1" } });
  });

  it("CATALOG_MANAGER: soft delete → success:true, softDeleted:true", async () => {
    mockDb.product.findUnique.mockResolvedValue({ title: "Bruja", deletedAt: null });
    mockDb.$transaction.mockResolvedValue([]);

mockAuthenticatedSession("CATALOG_MANAGER");

    const req = new NextRequest("http://localhost:3000/api/products/p1", { method: "DELETE" });
    const res = await DELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.softDeleted).toBe(true);
    expect(mockDb.product.delete).not.toHaveBeenCalled();
  });

  it("CATALOG_MANAGER: producto ya eliminado → 409", async () => {
    mockDb.product.findUnique.mockResolvedValue({
      title: "Bruja",
      deletedAt: new Date("2026-01-01"),
    });

mockAuthenticatedSession("CATALOG_MANAGER");

    const req = new NextRequest("http://localhost:3000/api/products/p1", { method: "DELETE" });
    const res = await DELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(409);
  });

  it("producto no encontrado → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);

mockAuthenticatedSession("ADMIN");

    const req = new NextRequest("http://localhost:3000/api/products/no-existe", { method: "DELETE" });
    const res = await DELETE(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });
});
