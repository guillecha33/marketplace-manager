/**
 * Tests de endpoints auxiliares:
 *   POST   /api/products/[id]/variants
 *   DELETE /api/products/[id]/variants?variantId=X
 *   GET    /api/seasons
 *   GET    /api/templates
 *   POST   /api/templates
 *   GET    /api/drafts
 *   POST   /api/drafts
 *   GET    /api/drafts/[id]
 *   DELETE /api/drafts/[id]
 *   GET    /api/stats
 *   GET    /api/me
 *   DELETE /api/templates/[id]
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
  productVariant: {
    create: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  },
  product: {
    findMany: vi.fn(),
    findUnique: vi.fn().mockResolvedValue(null),
    groupBy: vi.fn(),
    aggregate: vi.fn(),
  },
  template: {
    findMany: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  listingDraft: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  orderItem: {
    aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { POST: variantsPOST, DELETE: variantsDELETE } = await import(
  "../app/api/products/[id]/variants/route"
);
const { GET: seasonsGET } = await import("../app/api/seasons/route");
const { GET: categoriesGET } = await import("../app/api/categories/route");
const { GET: templatesGET, POST: templatesPOST } = await import("../app/api/templates/route");
const { DELETE: templateIdDELETE } = await import("../app/api/templates/[id]/route");
const { GET: draftsGET, POST: draftsPOST } = await import("../app/api/drafts/route");
const { GET: draftIdGET, DELETE: draftIdDELETE } = await import("../app/api/drafts/[id]/route");
const { GET: statsGET } = await import("../app/api/stats/route");
const { GET: meGET } = await import("../app/api/me/route");

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/products/[id]/variants
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/products/[id]/variants", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("crea variante con talla, color y stock → 201", async () => {
    mockDb.productVariant.create.mockResolvedValue({
      id: "var-1", productId: "p1", size: "M", color: "Negro", stock: 3,
    });

    const req = new NextRequest("http://localhost/api/products/p1/variants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ size: "M", color: "Negro", stock: 3 }),
    });

    const res = await variantsPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.size).toBe("M");
  });

  it("stock negativo → 400", async () => {
    const req = new NextRequest("http://localhost/api/products/p1/variants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ size: "M", stock: -1 }),
    });

    const res = await variantsPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
  });

  it("sin sesión → 401", async () => {
    const { mockUnauthenticated } = await import("./helpers/mock-auth");
    mockUnauthenticated();

    const req = new NextRequest("http://localhost/api/products/p1/variants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ size: "M", stock: 1 }),
    });

    const res = await variantsPOST(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(401);
    mockAuthenticatedSession(); // restore
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/products/[id]/variants?variantId=X
// ─────────────────────────────────────────────────────────────────────────────
describe("DELETE /api/products/[id]/variants", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/products/p1/variants?variantId=v1", { method: "DELETE" });
    const res = await variantsDELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("elimina variante → success:true", async () => {
    mockDb.productVariant.deleteMany.mockResolvedValue({ count: 1 });

    const req = new NextRequest(
      "http://localhost/api/products/p1/variants?variantId=var-1",
      { method: "DELETE" }
    );

    const res = await variantsDELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDb.productVariant.deleteMany).toHaveBeenCalledWith({
      where: { id: "var-1", productId: "p1" },
    });
  });

  it("sin variantId → 400", async () => {
    const req = new NextRequest(
      "http://localhost/api/products/p1/variants",
      { method: "DELETE" }
    );

    const res = await variantsDELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(400);
  });

  it("variante inexistente → 404", async () => {
    mockDb.productVariant.deleteMany.mockResolvedValue({ count: 0 });

    const req = new NextRequest(
      "http://localhost/api/products/p1/variants?variantId=not-found",
      { method: "DELETE" }
    );

    const res = await variantsDELETE(req, { params: Promise.resolve({ id: "p1" }) });
    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/seasons
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/seasons", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await seasonsGET();
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna lista ordenada de temporadas únicas", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { season: "Halloween" },
      { season: "Navidad" },
      { season: "Día de Muertos" },
    ]);

    const res = await seasonsGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.seasons).toEqual(["Día de Muertos", "Halloween", "Navidad"]);
  });

  it("filtra strings vacíos", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { season: "Halloween" },
      { season: "  " }, // solo espacios
    ]);

    const res = await seasonsGET();
    const data = await res.json();
    expect(data.seasons).toEqual(["Halloween"]);
  });

  it("retorna array vacío si no hay temporadas", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const res = await seasonsGET();
    const data = await res.json();
    expect(data.seasons).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET/POST /api/templates
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/templates", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await templatesGET(new NextRequest("http://localhost:3000/api/templates"));
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna lista de plantillas", async () => {
    mockDb.template.findMany.mockResolvedValue([
      { id: "t1", name: "Básica", titleTpl: "{{title}}", descTpl: "Desc" },
    ]);

    const res = await templatesGET(new NextRequest("http://localhost:3000/api/templates"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
  });
});

describe("POST /api/templates", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "T", titleTpl: "X", descTpl: "Y" }),
    });
    const res = await templatesPOST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("crea plantilla con datos válidos → 201", async () => {
    const created = { id: "t2", name: "Nueva", titleTpl: "T {{title}}", descTpl: "D {{desc}}", category: "general" };
    mockDb.template.create.mockResolvedValue(created);

    const req = new NextRequest("http://localhost/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nueva", titleTpl: "T {{title}}", descTpl: "D {{desc}}" }),
    });

    const res = await templatesPOST(req);
    expect(res.status).toBe(201);
  });

  it("nombre vacío → 400", async () => {
    const req = new NextRequest("http://localhost/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", titleTpl: "T", descTpl: "D" }),
    });

    const res = await templatesPOST(req);
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET/POST /api/drafts
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/drafts", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/drafts");
    const res = await draftsGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna lista de borradores", async () => {
    mockDb.listingDraft.findMany.mockResolvedValue([
      { id: "d1", productId: "p1", title: "Borrador 1", product: {}, template: null },
    ]);

    const req = new NextRequest("http://localhost/api/drafts");
    const res = await draftsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
  });

  it("filtra por productId si se pasa como query param", async () => {
    mockDb.listingDraft.findMany.mockResolvedValue([]);

    const req = new NextRequest("http://localhost/api/drafts?productId=p1");
    await draftsGET(req);

    const callWhere = mockDb.listingDraft.findMany.mock.calls[0][0].where;
    expect(callWhere).toEqual({ productId: "p1" });
  });
});

describe("POST /api/drafts", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1", title: "T", description: "D" }),
    });
    const res = await draftsPOST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("crea borrador con datos válidos → 201", async () => {
    const created = {
      id: "d2", productId: "p1", title: "Disfraz de Bruja", description: "Con capa incluida",
      product: {}, template: null,
    };
    mockDb.listingDraft.create.mockResolvedValue(created);

    const req = new NextRequest("http://localhost/api/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: "p1",
        title: "Disfraz de Bruja",
        description: "Con capa incluida",
      }),
    });

    const res = await draftsPOST(req);
    expect(res.status).toBe(201);
  });

  it("título vacío → 400", async () => {
    const req = new NextRequest("http://localhost/api/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1", title: "", description: "Desc" }),
    });

    const res = await draftsPOST(req);
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/categories
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/categories", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await categoriesGET();
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna lista ordenada de categorías únicas", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { category: "Disfraces" },
      { category: "Accesorios" },
      { category: "Zapatos" },
    ]);

    const res = await categoriesGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.categories).toEqual(["Accesorios", "Disfraces", "Zapatos"]);
  });

  it("filtra strings vacíos", async () => {
    mockDb.product.findMany.mockResolvedValue([
      { category: "Disfraces" },
      { category: "  " },
    ]);

    const res = await categoriesGET();
    const data = await res.json();
    expect(data.categories).toEqual(["Disfraces"]);
  });

  it("retorna array vacío si no hay categorías", async () => {
    mockDb.product.findMany.mockResolvedValue([]);

    const res = await categoriesGET();
    const data = await res.json();
    expect(data.categories).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/drafts/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/drafts/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/drafts/d1");
    const res = await draftIdGET(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(401);
  });

  it("retorna borrador existente → 200", async () => {
    mockDb.listingDraft.findUnique.mockResolvedValue({
      id: "d1", productId: "p1", title: "Disfraz de Bruja",
      description: "Con capa incluida", product: {}, template: null,
    });
    const req = new NextRequest("http://localhost/api/drafts/d1");
    const res = await draftIdGET(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe("d1");
  });

  it("borrador inexistente → 404", async () => {
    mockDb.listingDraft.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/drafts/xxx");
    const res = await draftIdGET(req, { params: Promise.resolve({ id: "xxx" }) });
    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/drafts/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("DELETE /api/drafts/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/drafts/d1", { method: "DELETE" });
    const res = await draftIdDELETE(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(401);
  });

  it("elimina borrador existente → 200", async () => {
    mockDb.listingDraft.deleteMany.mockResolvedValue({ count: 1 });
    const req = new NextRequest("http://localhost/api/drafts/d1", { method: "DELETE" });
    const res = await draftIdDELETE(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
  });

  it("borrador inexistente → 404", async () => {
    mockDb.listingDraft.deleteMany.mockResolvedValue({ count: 0 });
    const req = new NextRequest("http://localhost/api/drafts/xxx", { method: "DELETE" });
    const res = await draftIdDELETE(req, { params: Promise.resolve({ id: "xxx" }) });
    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/stats
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/stats", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await statsGET();
    expect(res.status).toBe(401);
  });

  it("retorna conteos por status y stock total → 200", async () => {
    mockDb.product.groupBy.mockResolvedValue([
      { status: "ACTIVE", _count: { _all: 5 } },
      { status: "PAUSED", _count: { _all: 2 } },
      { status: "SOLD",   _count: { _all: 1 } },
    ]);
    mockDb.product.aggregate.mockResolvedValue({ _sum: { stock: 42 } });

    const res = await statsGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.total).toBe(8);
    expect(data.active).toBe(5);
    expect(data.paused).toBe(2);
    expect(data.sold).toBe(1);
    expect(data.outOfStock).toBe(0);
    expect(data.totalStock).toBe(42);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/me
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/me", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await meGET();
    expect(res.status).toBe(401);
  });

  it("retorna datos del usuario autenticado → 200", async () => {
    const res = await meGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("id");
    expect(data).toHaveProperty("email");
    expect(data).toHaveProperty("role");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/templates/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("DELETE /api/templates/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/templates/t1", { method: "DELETE" });
    const res = await templateIdDELETE(req, { params: Promise.resolve({ id: "t1" }) });
    expect(res.status).toBe(401);
  });

  it("elimina plantilla existente → 200", async () => {
    mockDb.template.deleteMany.mockResolvedValue({ count: 1 });
    const req = new NextRequest("http://localhost/api/templates/t1", { method: "DELETE" });
    const res = await templateIdDELETE(req, { params: Promise.resolve({ id: "t1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
  });

  it("plantilla inexistente → 404", async () => {
    mockDb.template.deleteMany.mockResolvedValue({ count: 0 });
    const req = new NextRequest("http://localhost/api/templates/xxx", { method: "DELETE" });
    const res = await templateIdDELETE(req, { params: Promise.resolve({ id: "xxx" }) });
    expect(res.status).toBe(404);
  });
});
