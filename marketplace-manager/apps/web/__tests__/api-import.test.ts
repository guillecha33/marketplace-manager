import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth, mockUnauthenticated, mockAuthenticatedSession } from "./helpers/mock-auth";

// ─── Mock de autenticación ────────────────────────────────────────────────────
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ─── Mock de Prisma ───────────────────────────────────────────────────────────
const mockDb = {
  product: {
    findUnique: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ─── Mock de PapaParse ────────────────────────────────────────────────────────
const mockPapaParse = vi.fn();
vi.mock("papaparse", () => ({
  default: { parse: mockPapaParse },
}));

// Importar después de los mocks
const { POST } = await import("../app/api/import/route");

// Helper: construye un NextRequest con FormData + archivo CSV ficticio
function buildRequest(csvText: string): NextRequest {
  const file = new File([csvText], "products.csv", { type: "text/csv" });
  const formData = new FormData();
  formData.append("file", file);
  return new NextRequest("http://localhost:3000/api/import", {
    method: "POST",
    body: formData,
  });
}

// Helper: fila válida con encabezados estándar
const VALID_ROW = { sku: "DSF-001", title: "Disfraz de Bruja", price: "200", stock: "5" };
const HEADERS = ["sku", "title", "price", "stock"];

describe("POST /api/import", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockDb.product.findUnique.mockResolvedValue(null);
    mockDb.product.create.mockResolvedValue({ id: "new-id" });
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    mockPapaParse.mockReturnValue({ data: [], meta: { fields: [] } });
    const req = buildRequest("sku,title,price\n");
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("sin archivo → 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/import", {
      method: "POST",
      body: new FormData(),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("archivo");
  });

  it("CSV vacío → 400", async () => {
    mockPapaParse.mockReturnValue({ data: [], meta: { fields: [] } });
    const req = buildRequest("");
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("vacío");
  });

  it("fila válida → importada (imported: 1)", async () => {
    mockPapaParse.mockReturnValue({ data: [VALID_ROW], meta: { fields: HEADERS } });
    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.imported).toBe(1);
    expect(data.updated).toBe(0);
    expect(data.errors).toHaveLength(0);
  });

  it("SKU existente → actualizado (updated: 1)", async () => {
    mockPapaParse.mockReturnValue({ data: [VALID_ROW], meta: { fields: HEADERS } });
    mockDb.product.findUnique.mockResolvedValue({ id: "existing-id", sku: "DSF-001" });
    mockDb.product.update.mockResolvedValue({ id: "existing-id" });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.updated).toBe(1);
    expect(data.imported).toBe(0);
  });

  it("fila con SKU vacío → error en fila", async () => {
    const badRow = { sku: "", title: "Disfraz", price: "150" };
    mockPapaParse.mockReturnValue({ data: [badRow], meta: { fields: ["sku", "title", "price"] } });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.imported).toBe(0);
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0].row).toBe(2);
  });

  it("fila con precio inválido → error en fila", async () => {
    const badRow = { sku: "ABC", title: "Test", price: "gratis" };
    mockPapaParse.mockReturnValue({ data: [badRow], meta: { fields: ["sku", "title", "price"] } });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0].reason).toContain("price");
  });

  it("fila con precio 0 → error en fila", async () => {
    const badRow = { sku: "ABC", title: "Test", price: "0" };
    mockPapaParse.mockReturnValue({ data: [badRow], meta: { fields: ["sku", "title", "price"] } });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.errors).toHaveLength(1);
  });

  it("fila con salePrice >= price → error en fila", async () => {
    const badRow = { sku: "ABC", title: "Test", price: "100", sale_price: "100" };
    mockPapaParse.mockReturnValue({
      data: [badRow],
      meta: { fields: ["sku", "title", "price", "sale_price"] },
    });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0].reason).toContain("salePrice");
  });

  it("fila con salePrice menor al precio → importada correctamente", async () => {
    const row = { sku: "ABC", title: "Test", price: "100", sale_price: "80" };
    mockPapaParse.mockReturnValue({
      data: [row],
      meta: { fields: ["sku", "title", "price", "sale_price"] },
    });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.imported).toBe(1);
    expect(data.errors).toHaveLength(0);

    // Verifica que se guardó salePrice=80 (no null)
    const createCall = mockDb.product.create.mock.calls[0][0].data;
    expect(createCall.salePrice).toBe(80);
  });

  it("mix de filas válidas e inválidas → conteos correctos", async () => {
    const rows = [
      { sku: "OK-001", title: "Producto uno", price: "100" },
      { sku: "", title: "Sin SKU", price: "50" }, // inválida
      { sku: "OK-002", title: "Producto dos", price: "200" },
    ];
    mockPapaParse.mockReturnValue({
      data: rows,
      meta: { fields: ["sku", "title", "price"] },
    });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.imported).toBe(2);
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0].row).toBe(3); // fila 2 de datos = fila 3 (1-indexed con encabezado)
  });

  it("columnas con nombres alternativos (Precio, Título, SKU) → importa correctamente", async () => {
    const row = { SKU: "ALT-001", Título: "Disfraz Alt", Precio: "150" };
    mockPapaParse.mockReturnValue({
      data: [row],
      meta: { fields: ["SKU", "Título", "Precio"] },
    });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.imported).toBe(1);

    const createCall = mockDb.product.create.mock.calls[0][0].data;
    expect(createCall.sku).toBe("ALT-001");
    expect(createCall.title).toBe("Disfraz Alt");
    expect(createCall.price).toBe(150);
  });

  it("columna temporada en CSV → se guarda como season normalizado", async () => {
    const row = { sku: "DSF-002", title: "Bruja", price: "200", temporada: "halloween" };
    mockPapaParse.mockReturnValue({
      data: [row],
      meta: { fields: ["sku", "title", "price", "temporada"] },
    });

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.imported).toBe(1);

    const createCall = mockDb.product.create.mock.calls[0][0].data;
    expect(createCall.season).toBe("Halloween");
  });

  it("error de BD en una fila → se registra como error y continúa", async () => {
    const rows = [
      { sku: "DB-ERR", title: "Falla BD", price: "100" },
      { sku: "DB-OK", title: "Éxito", price: "200" },
    ];
    mockPapaParse.mockReturnValue({ data: rows, meta: { fields: ["sku", "title", "price"] } });

    // Primera fila falla en DB, segunda tiene un producto nuevo
    mockDb.product.findUnique
      .mockResolvedValueOnce(null) // DB-ERR → no existe
      .mockResolvedValueOnce(null); // DB-OK → no existe

    mockDb.product.create
      .mockRejectedValueOnce(new Error("Duplicate key")) // DB-ERR falla
      .mockResolvedValueOnce({ id: "new" }); // DB-OK ok

    const req = buildRequest("csv-content-not-used-because-mocked");
    const res = await POST(req);
    const data = await res.json();
    expect(data.imported).toBe(1);
    expect(data.errors).toHaveLength(1);
    expect(data.errors[0].sku).toBe("DB-ERR");
    expect(data.errors[0].reason).toContain("Duplicate key");
  });
});
