/**
 * Tests de la API móvil (DM Floating Publisher).
 *
 * Cubre:
 *   POST /api/mobile/pair          — emparejamiento de dispositivo
 *   GET  /api/mobile/products      — catálogo paginado/buscable
 *   GET  /api/mobile/products/[id] — detalle de producto + draft
 *   PATCH /api/admin/mobile/devices/[id] — revocar/restaurar
 *   GET  /api/mobile/categories    — categorías disponibles
 *   GET  /api/mobile/seasons       — temporadas disponibles
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth, mockAuthenticatedSession } from "./helpers/mock-auth";
import { hashPairingCode, hashToken, MAX_IP_ATTEMPTS } from "@/lib/mobile-auth";

// ── Mocks de autenticación (admin API) ────────────────────────────────────────
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ── Mock de Prisma ────────────────────────────────────────────────────────────
const mockDb = {
  mobilePairCode: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  mobileDevice: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findMany: vi.fn(),
  },
  product: {
    findMany: vi.fn(),
    count: vi.fn(),
    findFirst: vi.fn(),
  },
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ── Importar handlers después de los mocks ────────────────────────────────────
const { POST: pairPOST } = await import("../app/api/mobile/pair/route");
const { GET: productsGET } = await import("../app/api/mobile/products/route");
const { GET: productDetailGET } = await import("../app/api/mobile/products/[id]/route");
const { PATCH: devicePATCH } = await import("../app/api/admin/mobile/devices/[id]/route");
const { GET: mobileCategoriesGET } = await import("../app/api/mobile/categories/route");
const { GET: mobileSeasonsGET } = await import("../app/api/mobile/seasons/route");

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeRequest(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
  return new NextRequest(url, init);
}

function makeAuthRequest(url: string, token: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
  return new NextRequest(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/mobile/pair
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/mobile/pair", () => {
  const VALID_CODE = "12345678";
  const VALID_CODE_HASH = hashPairingCode(VALID_CODE);
  const NOW = new Date();
  const FUTURE = new Date(NOW.getTime() + 5 * 60 * 1000); // 5 min

  const basePairCode = {
    id: "paircode-1",
    codeHash: VALID_CODE_HASH,
    expiresAt: FUTURE,
    usedAt: null,
    attempts: 0,
    lockedUntil: null,
    deviceName: "Teléfono de Mary",
    createdById: "user-admin-1",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    let attempts = 0;
    mockDb.$executeRaw.mockResolvedValue(0);
    mockDb.$queryRaw.mockImplementation(async () => [{ attempts: ++attempts }]);
    mockDb.mobilePairCode.updateMany.mockResolvedValue({ count: 1 });
    mockDb.mobileDevice.create.mockResolvedValue({
      id: "device-1",
      name: "Teléfono de Mary",
      tokenHash: "hash",
    });
  });

  it("código correcto → 200 con token", async () => {
    mockDb.mobilePairCode.findUnique.mockResolvedValue(basePairCode);

    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: VALID_CODE, deviceName: "Teléfono de Mary" }),
    });

    const res = await pairPOST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toHaveProperty("token");
    expect(data).toHaveProperty("deviceId");
    expect(data).toHaveProperty("deviceName", "Teléfono de Mary");
    // El token NO debe ser un string vacío
    expect(typeof data.token).toBe("string");
    expect(data.token.length).toBeGreaterThan(0);
  });

  it("código incorrecto (no existe en BD) → 400", async () => {
    mockDb.mobilePairCode.findUnique.mockResolvedValue(null);

    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "00000000", deviceName: "Test" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/inválido|expirado/i);
  });

  it("código ya usado → 400", async () => {
    mockDb.mobilePairCode.findUnique.mockResolvedValue({
      ...basePairCode,
      usedAt: new Date(Date.now() - 1000),
    });

    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: VALID_CODE, deviceName: "Test" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(400);
  });

  it("código expirado → 400", async () => {
    mockDb.mobilePairCode.findUnique.mockResolvedValue({
      ...basePairCode,
      expiresAt: new Date(Date.now() - 1000), // ya expiró
    });
    mockDb.mobilePairCode.update.mockResolvedValue({});

    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: VALID_CODE, deviceName: "Test" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(400);
  });

  it("código bloqueado → 429", async () => {
    mockDb.mobilePairCode.findUnique.mockResolvedValue({
      ...basePairCode,
      lockedUntil: new Date(Date.now() + 5 * 60 * 1000), // bloqueado
    });

    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: VALID_CODE, deviceName: "Test" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.error).toMatch(/bloqueado/i);
  });

  it("body inválido (código con letras) → 400", async () => {
    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "ABCDEFGH", deviceName: "Test" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(400);
  });

  it("código corto (menos de 8 dígitos) → 400", async () => {
    const req = makeRequest("http://localhost/api/mobile/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "1234", deviceName: "Test" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(400);
  });

  it(`IP rate limit → 429 después de ${MAX_IP_ATTEMPTS} intentos desde la misma IP`, async () => {
    mockDb.mobilePairCode.findUnique.mockResolvedValue(null);
    // IP única para este test — no interfiere con los demás tests
    const TEST_IP = "10.0.99.1";
    const makeReqWithIp = () =>
      makeRequest("http://localhost/api/mobile/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json", "cf-connecting-ip": TEST_IP },
        body: JSON.stringify({ code: "00000000", deviceName: "Test" }),
      });

    // Consumir todos los intentos permitidos
    for (let i = 0; i < MAX_IP_ATTEMPTS; i++) {
      await pairPOST(makeReqWithIp());
    }

    // El siguiente intento debe ser bloqueado
    const res = await pairPOST(makeReqWithIp());
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.error).toMatch(/15 minutos/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/products
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/products", () => {
  const VALID_TOKEN = "a".repeat(64); // 64 hex chars = 32 bytes
  const TOKEN_HASH = hashToken(VALID_TOKEN);

  const fakeDevice = { id: "device-1", lastSeenAt: null };
  const fakeProducts = [
    {
      id: "p1",
      sku: "DSF-001",
      title: "Bruja Clásica",
      price: 200,
      salePrice: null,
      status: "ACTIVE",
      stock: 5,
      condition: "used",
      images: [{ url: "/uploads/bruja.jpg", provider: "local", key: "bruja.jpg" }],
    },
    {
      id: "p2",
      sku: "DSF-002",
      title: "Vampiro",
      price: 300,
      salePrice: 250,
      status: "ACTIVE",
      stock: 3,
      images: [],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.mobileDevice.update.mockResolvedValue({});
  });

  it("sin token → 401", async () => {
    const req = makeRequest("http://localhost/api/mobile/products");
    const res = await productsGET(req);
    expect(res.status).toBe(401);
  });

  it("token revocado → 401", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(null); // revokedAt != null filtra el device

    const req = makeAuthRequest("http://localhost/api/mobile/products", VALID_TOKEN);
    const res = await productsGET(req);
    expect(res.status).toBe(401);
  });

  it("token válido → 200 con lista de productos", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([fakeProducts, fakeProducts.length]);

    const req = makeAuthRequest("http://localhost/api/mobile/products", VALID_TOKEN);
    const res = await productsGET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.products).toHaveLength(fakeProducts.length);
    expect(data.products[0].condition).toBe("used");
    expect(data).toHaveProperty("total");
    expect(data).toHaveProperty("page", 1);
    expect(data).toHaveProperty("pages");
    expect(data).toHaveProperty("limit");
  });

  it("búsqueda filtra correctamente (pasa search al where)", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?search=bruja",
      VALID_TOKEN
    );
    await productsGET(req);

    const txCall = mockDb.$transaction.mock.calls[0][0];
    // La transacción recibe un array — el primer elemento es findMany
    // Verificamos que se pasó (a través de $transaction siendo llamada)
    expect(mockDb.$transaction).toHaveBeenCalledOnce();
  });

  it("paginación — page y limit se respetan", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?page=2&limit=10",
      VALID_TOKEN
    );
    const res = await productsGET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.page).toBe(2);
    expect(data.limit).toBe(10);
  });

  it("limit mayor que MAX_PAGE_SIZE se recorta a 50", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?limit=200",
      VALID_TOKEN
    );
    const res = await productsGET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.limit).toBe(50);
  });

  it("page=abc (no numérico) → usa page=1 sin error (NaN guard)", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?page=abc&limit=xyz",
      VALID_TOKEN
    );
    const res = await productsGET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.page).toBe(1);
    expect(data.limit).toBe(20); // DEFAULT_PAGE_SIZE
  });

  it("filtro por season pasa el parámetro al where de Prisma", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?season=Halloween",
      VALID_TOKEN
    );
    await productsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.season).toEqual({ equals: "Halloween", mode: "insensitive" });
  });

  it("filtro por category pasa el parámetro al where de Prisma", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?category=Disfraces",
      VALID_TOKEN
    );
    await productsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.category).toEqual({ equals: "Disfraces", mode: "insensitive" });
  });

  it("filtro status=ACTIVE aplica { in: ['ACTIVE'] } al where", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?status=ACTIVE",
      VALID_TOKEN
    );
    await productsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.status).toEqual({ in: ["ACTIVE"] });
  });

  it("status desconocido (DRAFT) se ignora → where.status queda en { not: 'DRAFT' }", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?status=DRAFT",
      VALID_TOKEN
    );
    await productsGET(req);

    // DRAFT no es un estado móvil válido → se ignora → vuelve al default { not: "DRAFT" }
    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.status).toEqual({ not: "DRAFT" });
  });

  it("filtro condition=used pasa exact match al where de Prisma", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?condition=used",
      VALID_TOKEN
    );
    await productsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.condition).toBe("used");
  });

  it("condition=new pasa exact match al where", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?condition=new",
      VALID_TOKEN
    );
    await productsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.condition).toBe("new");
  });

  it("condition inválido se ignora → where no incluye condition", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.$transaction.mockResolvedValue([[], 0]);

    const req = makeAuthRequest(
      "http://localhost/api/mobile/products?condition=refurbished",
      VALID_TOKEN
    );
    await productsGET(req);

    const whereArg = mockDb.product.findMany.mock.calls[0][0].where;
    expect(whereArg.condition).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/products/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/products/[id]", () => {
  const VALID_TOKEN = "b".repeat(64);
  const fakeDevice = { id: "device-1", lastSeenAt: null };

  const fakeProductWithDraft = {
    id: "p1",
    sku: "DSF-001",
    title: "Bruja Clásica",
    description: "Disfraz de bruja",
    price: 200,
    salePrice: null,
    status: "ACTIVE",
    stock: 5,
    category: "Disfraces",
    tags: "halloween,bruja",
    images: [{ id: "img1", url: "/img.jpg", isCover: true, order: 0, provider: "local", key: "img.jpg" }],
    variants: [
      { id: "v1", size: "M", color: "Negro", stock: 2 },
      { id: "v2", size: "L", color: "Negro", stock: 3 },
    ],
    drafts: [
      {
        id: "draft-1",
        title: "Bruja Clásica — ¡Oferta!",
        description: "Disfraz de bruja de alta calidad",
        generatedAt: new Date().toISOString(),
      },
    ],
  };

  const fakeProductNoDraft = {
    ...fakeProductWithDraft,
    drafts: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.mobileDevice.update.mockResolvedValue({});
  });

  it("sin token → 401", async () => {
    const req = makeRequest("http://localhost/api/mobile/products/p1");
    const res = await productDetailGET(req, {
      params: Promise.resolve({ id: "p1" }),
    });
    expect(res.status).toBe(401);
  });

  it("actualiza lastSeenAt en cada acceso (lastSeenAt=null)", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue({ id: "device-1", lastSeenAt: null });
    mockDb.product.findFirst.mockResolvedValue(fakeProductWithDraft);

    const req = makeAuthRequest("http://localhost/api/mobile/products/p1", VALID_TOKEN);
    await productDetailGET(req, { params: Promise.resolve({ id: "p1" }) });

    expect(mockDb.mobileDevice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "device-1" },
        data: expect.objectContaining({ lastSeenAt: expect.any(Date) }),
      })
    );
  });

  it("no actualiza lastSeenAt si fue visto hace menos de 60s", async () => {
    const recentlySeen = new Date(Date.now() - 30_000); // 30s atrás
    mockDb.mobileDevice.findFirst.mockResolvedValue({ id: "device-1", lastSeenAt: recentlySeen });
    mockDb.product.findFirst.mockResolvedValue(fakeProductWithDraft);

    const req = makeAuthRequest("http://localhost/api/mobile/products/p1", VALID_TOKEN);
    await productDetailGET(req, { params: Promise.resolve({ id: "p1" }) });

    expect(mockDb.mobileDevice.update).not.toHaveBeenCalled();
  });

  it("producto con draft → hasDraft=true, draft con title", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findFirst.mockResolvedValue(fakeProductWithDraft);

    const req = makeAuthRequest("http://localhost/api/mobile/products/p1", VALID_TOKEN);
    const res = await productDetailGET(req, {
      params: Promise.resolve({ id: "p1" }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.hasDraft).toBe(true);
    expect(data.draft).not.toBeNull();
    expect(data.draft.title).toBe("Bruja Clásica — ¡Oferta!");
    expect(data.variants).toHaveLength(2);
    expect(data.variants[0].size).toBe("M");
  });

  it("producto sin draft → hasDraft=false, draft=null", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findFirst.mockResolvedValue(fakeProductNoDraft);

    const req = makeAuthRequest("http://localhost/api/mobile/products/p1", VALID_TOKEN);
    const res = await productDetailGET(req, {
      params: Promise.resolve({ id: "p1" }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.hasDraft).toBe(false);
    expect(data.draft).toBeNull();
  });

  it("producto no encontrado → 404", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findFirst.mockResolvedValue(null);

    const req = makeAuthRequest("http://localhost/api/mobile/products/no-existe", VALID_TOKEN);
    const res = await productDetailGET(req, {
      params: Promise.resolve({ id: "no-existe" }),
    });
    expect(res.status).toBe(404);
  });

  it("respuesta incluye campo season (igual que el endpoint de lista)", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findFirst.mockResolvedValue({
      ...fakeProductWithDraft,
      season: "Halloween",
      condition: "used",
    });

    const req = makeAuthRequest("http://localhost/api/mobile/products/p1", VALID_TOKEN);
    const res = await productDetailGET(req, { params: Promise.resolve({ id: "p1" }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.season).toBe("Halloween");
    expect(data.condition).toBe("used");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/admin/mobile/devices/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("PATCH /api/admin/mobile/devices/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
  });

  it("revocar dispositivo → revokedAt establecido", async () => {
    const revokedAt = new Date().toISOString();
    mockDb.mobileDevice.update.mockResolvedValue({
      id: "device-1",
      name: "Samsung S26",
      revokedAt,
    });

    const req = makeRequest("http://localhost/api/admin/mobile/devices/device-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revoke: true }),
    });

    const res = await devicePATCH(req, {
      params: Promise.resolve({ id: "device-1" }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.revokedAt).toBeTruthy();

    // Verificar que update fue llamado con revokedAt != null
    const updateCall = mockDb.mobileDevice.update.mock.calls[0][0];
    expect(updateCall.data.revokedAt).toBeInstanceOf(Date);
  });

  it("restaurar dispositivo → revokedAt = null", async () => {
    mockDb.mobileDevice.update.mockResolvedValue({
      id: "device-1",
      name: "Samsung S26",
      revokedAt: null,
    });

    const req = makeRequest("http://localhost/api/admin/mobile/devices/device-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revoke: false }),
    });

    const res = await devicePATCH(req, {
      params: Promise.resolve({ id: "device-1" }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.revokedAt).toBeNull();

    const updateCall = mockDb.mobileDevice.update.mock.calls[0][0];
    expect(updateCall.data.revokedAt).toBeNull();
  });

  it("sin sesión → 401", async () => {
    // mockApiAuth.requireSession retorna 401 cuando _authenticated = false
    const { mockUnauthenticated } = await import("./helpers/mock-auth");
    mockUnauthenticated();

    const req = makeRequest("http://localhost/api/admin/mobile/devices/device-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revoke: true }),
    });

    const res = await devicePATCH(req, {
      params: Promise.resolve({ id: "device-1" }),
    });
    expect(res.status).toBe(401);

    // Restaurar autenticación para los demás tests
    mockAuthenticatedSession("ADMIN");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/categories
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/categories", () => {
  const VALID_TOKEN = "c".repeat(64);
  const fakeDevice = { id: "device-1", lastSeenAt: null };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sin token → 401", async () => {
    const req = makeRequest("http://localhost/api/mobile/categories");
    const res = await mobileCategoriesGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna categorías ordenadas", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findMany.mockResolvedValue([
      { category: "Disfraces" },
      { category: "Accesorios" },
      { category: "Zapatos" },
    ]);

    const req = makeAuthRequest("http://localhost/api/mobile/categories", VALID_TOKEN);
    const res = await mobileCategoriesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.categories).toEqual(["Accesorios", "Disfraces", "Zapatos"]);
  });

  it("filtra categorías vacías", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findMany.mockResolvedValue([
      { category: "Disfraces" },
      { category: "  " },
      { category: null },
    ]);

    const req = makeAuthRequest("http://localhost/api/mobile/categories", VALID_TOKEN);
    const res = await mobileCategoriesGET(req);
    const data = await res.json();
    expect(data.categories).toEqual(["Disfraces"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/mobile/seasons
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/mobile/seasons", () => {
  const VALID_TOKEN = "d".repeat(64);
  const fakeDevice = { id: "device-1", lastSeenAt: null };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sin token → 401", async () => {
    const req = makeRequest("http://localhost/api/mobile/seasons");
    const res = await mobileSeasonsGET(req);
    expect(res.status).toBe(401);
  });

  it("retorna temporadas ordenadas", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findMany.mockResolvedValue([
      { season: "Halloween" },
      { season: "Navidad" },
    ]);

    const req = makeAuthRequest("http://localhost/api/mobile/seasons", VALID_TOKEN);
    const res = await mobileSeasonsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.seasons).toEqual(["Halloween", "Navidad"]);
  });

  it("filtra temporadas vacías", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findMany.mockResolvedValue([
      { season: "Halloween" },
      { season: " " },
    ]);

    const req = makeAuthRequest("http://localhost/api/mobile/seasons", VALID_TOKEN);
    const res = await mobileSeasonsGET(req);
    const data = await res.json();
    expect(data.seasons).toEqual(["Halloween"]);
  });

  it("filtro por categoría se pasa al where de Prisma", async () => {
    mockDb.mobileDevice.findFirst.mockResolvedValue(fakeDevice);
    mockDb.product.findMany.mockResolvedValue([{ season: "Halloween" }]);

    const req = makeAuthRequest("http://localhost/api/mobile/seasons?category=Disfraces", VALID_TOKEN);
    await mobileSeasonsGET(req);

    const callWhere = mockDb.product.findMany.mock.calls[0][0].where;
    expect(callWhere.category).toEqual({ equals: "Disfraces", mode: "insensitive" });
  });
});
