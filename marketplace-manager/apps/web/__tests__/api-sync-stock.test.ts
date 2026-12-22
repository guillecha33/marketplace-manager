/**
 * Tests de PATCH /api/products/[id]/sync-stock
 *
 * Endpoint máquina-a-máquina: DM envía actualizaciones de stock al Publicador.
 * Autenticado con X-Sync-Key (no NextAuth).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ─── Mock de api-auth (evitar dependencia de next-auth / DISFRACES_MARY_SYNC_KEY) ──
const mockRequireSyncKey = vi.fn(() => null as ReturnType<typeof import("@/lib/sync-key").requireSyncKey>);
vi.mock("@/lib/api-auth", () => ({
  requireSyncKey: mockRequireSyncKey,
}));

// ─── Mock de Prisma ───────────────────────────────────────────────────────────
const mockDb = {
  syncQueue: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  product: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ─── Importar después de los mocks ───────────────────────────────────────────
const { PATCH } = await import("../app/api/products/[id]/sync-stock/route");

function makeRequest(id: string, body: object, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost/api/products/${id}/sync-stock`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/products/[id]/sync-stock", () => {
  const fakeProduct = { id: "prod-1", sku: "DSF-001", status: "ACTIVE", stock: 10 };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireSyncKey.mockReturnValue(null); // null = autenticado
    mockDb.syncQueue.findFirst.mockResolvedValue(null); // no procesado antes
    mockDb.syncQueue.create.mockResolvedValue({});
    mockDb.product.findUnique.mockResolvedValue(fakeProduct);
    mockDb.product.update.mockResolvedValue(fakeProduct);
  });

  // ── Autenticación ─────────────────────────────────────────────────────────
  it("sin sync-key → 401", async () => {
    const { NextResponse } = await import("next/server");
    mockRequireSyncKey.mockReturnValue(
      NextResponse.json({ error: "Clave inválida" }, { status: 401 })
    );

    const req = makeRequest("prod-1", { stock: 5, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(401);
  });

  // ── Validación del body ───────────────────────────────────────────────────
  it("body inválido (JSON malformado) → 400", async () => {
    const req = new NextRequest("http://localhost/api/products/prod-1/sync-stock", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{ invalid json",
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("JSON");
  });

  it("stock negativo → 400", async () => {
    const req = makeRequest("prod-1", { stock: -1, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(400);
  });

  it("falta campo active → 400", async () => {
    const req = makeRequest("prod-1", { stock: 5 });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(400);
  });

  it("producto no encontrado → 404", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const req = makeRequest("no-existe", { stock: 5, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });

  // ── Lógica de status ──────────────────────────────────────────────────────
  it("active=false en producto ACTIVE → status queda OUT_OF_STOCK", async () => {
    mockDb.product.findUnique.mockResolvedValue({ ...fakeProduct, status: "ACTIVE" });
    const req = makeRequest("prod-1", { stock: 0, active: false });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);

    const updateCall = mockDb.product.update.mock.calls[0][0].data;
    expect(updateCall.status).toBe("OUT_OF_STOCK");
  });

  it("active=true en producto OUT_OF_STOCK → reactiva a ACTIVE", async () => {
    mockDb.product.findUnique.mockResolvedValue({ ...fakeProduct, status: "OUT_OF_STOCK" });
    const req = makeRequest("prod-1", { stock: 5, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);

    const updateCall = mockDb.product.update.mock.calls[0][0].data;
    expect(updateCall.status).toBe("ACTIVE");
  });

  it("active=true en producto PAUSED → NO reactiva (protección admin)", async () => {
    mockDb.product.findUnique.mockResolvedValue({ ...fakeProduct, status: "PAUSED" });
    const req = makeRequest("prod-1", { stock: 10, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);

    const updateCall = mockDb.product.update.mock.calls[0][0].data;
    expect(updateCall.status).toBe("PAUSED"); // sin cambio
  });

  it("active=true en producto SOLD → NO reactiva (protección admin)", async () => {
    mockDb.product.findUnique.mockResolvedValue({ ...fakeProduct, status: "SOLD" });
    const req = makeRequest("prod-1", { stock: 3, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);

    const updateCall = mockDb.product.update.mock.calls[0][0].data;
    expect(updateCall.status).toBe("SOLD"); // sin cambio
  });

  it("active=false en producto PAUSED → status no cambia a OUT_OF_STOCK (ya pausado)", async () => {
    mockDb.product.findUnique.mockResolvedValue({ ...fakeProduct, status: "PAUSED" });
    const req = makeRequest("prod-1", { stock: 0, active: false });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });

    const updateCall = mockDb.product.update.mock.calls[0][0].data;
    expect(updateCall.status).toBe("PAUSED"); // se mantiene PAUSED, no pasa a OUT_OF_STOCK
  });

  it("retorna updated:true con stock y status correctos", async () => {
    mockDb.product.findUnique.mockResolvedValue({ ...fakeProduct, status: "ACTIVE" });
    const req = makeRequest("prod-1", { stock: 7, active: true });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    const data = await res.json();
    expect(data.updated).toBe(true);
    expect(data.stock).toBe(7);
    expect(data.status).toBe("ACTIVE");
  });

  // ── Idempotencia ──────────────────────────────────────────────────────────
  it("idempotency-key ya procesada → skipped:true sin modificar BD", async () => {
    mockDb.syncQueue.findFirst.mockResolvedValue({ id: "sq-1" }); // ya procesado
    const req = makeRequest("prod-1", { stock: 5, active: true }, {
      "x-idempotency-key": "evt-abc123",
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.skipped).toBe(true);
    expect(data.reason).toBe("already_processed");
    expect(mockDb.product.update).not.toHaveBeenCalled();
  });

  it("idempotency-key nueva → se procesa y se guarda en syncQueue", async () => {
    mockDb.syncQueue.findFirst.mockResolvedValue(null); // no procesado
    const req = makeRequest("prod-1", { stock: 5, active: true }, {
      "x-idempotency-key": "evt-new-456",
    });

    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.product.update).toHaveBeenCalled();
    expect(mockDb.syncQueue.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          operation: "dm_stock_sync",
          payload: "evt-new-456",
          status: "DONE",
        }),
      })
    );
  });

  it("sin idempotency-key → procesa sin guardar en syncQueue", async () => {
    const req = makeRequest("prod-1", { stock: 5, active: true });
    // No x-idempotency-key header

    const res = await PATCH(req, { params: Promise.resolve({ id: "prod-1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.syncQueue.create).not.toHaveBeenCalled();
  });
});
