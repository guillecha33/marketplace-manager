import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock fetch global
const mockFetch = vi.fn();
global.fetch = mockFetch;

// Mock db
vi.mock("@/lib/db", () => ({
  db: {
    syncQueue: {
      create: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      update: vi.fn().mockResolvedValue({}),
    },
    product: {
      findUnique: vi.fn().mockResolvedValue({ disfracesMaryCopyId: null }),
      update: vi.fn().mockResolvedValue({}),
    },
  },
}));

describe("disfraces-mary-sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    process.env.DISFRACES_MARY_API_URL = "http://localhost:3000";
    process.env.DISFRACES_MARY_SYNC_KEY = "test-key";
  });

  it("isSyncConfigured retorna true cuando hay URL y KEY", async () => {
    const { isSyncConfigured } = await import("@/lib/disfraces-mary-sync");
    expect(isSyncConfigured()).toBe(true);
  });

  it("isSyncConfigured retorna false sin URL", async () => {
    delete process.env.DISFRACES_MARY_API_URL;
    const { isSyncConfigured } = await import("@/lib/disfraces-mary-sync");
    expect(isSyncConfigured()).toBe(false);
  });

  it("syncCreateProduct encola si fetch falla", async () => {
    const { syncCreateProduct } = await import("@/lib/disfraces-mary-sync");
    const { db } = await import("@/lib/db");

    mockFetch.mockRejectedValueOnce(new Error("Connection refused"));

    const result = await syncCreateProduct("product-123", {
      name: "Disfraz test",
      price: 100,
    });

    expect(result).toBeNull();
    expect(db.syncQueue.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          productId: "product-123",
          operation: "create",
          status: "PENDING",
        }),
      })
    );
  });

  it("syncCreateProduct devuelve ID si fetch tiene éxito", async () => {
    const { syncCreateProduct } = await import("@/lib/disfraces-mary-sync");

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: 42, slug: "disfraz-test" }),
    });

    const result = await syncCreateProduct("product-456", {
      name: "Disfraz ok",
      price: 200,
    });

    expect(result).toBe(42);
  });

  it("syncUpdateProduct encola si fetch falla", async () => {
    const { syncUpdateProduct } = await import("@/lib/disfraces-mary-sync");
    const { db } = await import("@/lib/db");

    mockFetch.mockRejectedValueOnce(new Error("Network error"));

    const result = await syncUpdateProduct("product-789", 10, { active: false, stock: 0 });

    expect(result).toBe(false);
    expect(db.syncQueue.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          productId: "product-789",
          operation: "update_status",
          status: "PENDING",
        }),
      })
    );
  });

  it("syncUpdateProduct retorna true si fetch tiene éxito", async () => {
    const { syncUpdateProduct } = await import("@/lib/disfraces-mary-sync");

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: 10, active: false }),
    });

    const result = await syncUpdateProduct("product-abc", 10, { active: false });
    expect(result).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// processSyncQueue
// ─────────────────────────────────────────────────────────────────────────────
describe("processSyncQueue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    process.env.DISFRACES_MARY_API_URL = "http://localhost:3000";
    process.env.DISFRACES_MARY_SYNC_KEY = "test-key";
  });

  it("retorna {0,0} si no está configurado", async () => {
    delete process.env.DISFRACES_MARY_API_URL;
    const { processSyncQueue } = await import("@/lib/disfraces-mary-sync");
    const result = await processSyncQueue();
    expect(result).toEqual({ processed: 0, failed: 0 });
  });

  it("procesa cola vacía sin errores", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.syncQueue.findMany).mockResolvedValue([]);
    const { processSyncQueue } = await import("@/lib/disfraces-mary-sync");

    const result = await processSyncQueue();
    expect(result).toEqual({ processed: 0, failed: 0 });
  });

  it("operación 'create' exitosa → processed++, actualiza disfracesMaryCopyId", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.syncQueue.findMany).mockResolvedValue([
      { id: "sq-1", productId: "p-1", operation: "create", payload: JSON.stringify({ name: "Disfraz" }), attempts: 0 },
    ] as any);
    vi.mocked(db.product.findUnique).mockResolvedValue({ disfracesMaryCopyId: null } as any);
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 99 }) } as any);

    const { processSyncQueue } = await import("@/lib/disfraces-mary-sync");
    const result = await processSyncQueue();

    expect(result.processed).toBe(1);
    expect(result.failed).toBe(0);
    expect(db.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { disfracesMaryCopyId: 99 } })
    );
    expect(db.syncQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "DONE" }) })
    );
  });

  it("operación 'create' ya tiene disfracesMaryCopyId → marca DONE sin fetch (idempotencia)", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.syncQueue.findMany).mockResolvedValue([
      { id: "sq-2", productId: "p-2", operation: "create", payload: JSON.stringify({}), attempts: 1 },
    ] as any);
    vi.mocked(db.product.findUnique).mockResolvedValue({ disfracesMaryCopyId: 42 } as any);

    const { processSyncQueue } = await import("@/lib/disfraces-mary-sync");
    const result = await processSyncQueue();

    expect(result.processed).toBe(1);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(db.syncQueue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "DONE" }) })
    );
  });

  it("fallo en intento 2 → incrementa intentos y aplica backoff (sigue PENDING)", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.syncQueue.findMany).mockResolvedValue([
      { id: "sq-3", productId: "p-3", operation: "update_status", payload: JSON.stringify({ dmId: 10, active: false }), attempts: 1 },
    ] as any);
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500 } as any);

    const { processSyncQueue } = await import("@/lib/disfraces-mary-sync");
    const result = await processSyncQueue();

    expect(result.processed).toBe(0);
    expect(result.failed).toBe(0); // solo falla definitivamente al llegar a 3
    const updateCall = vi.mocked(db.syncQueue.update).mock.calls[0][0] as any;
    expect(updateCall.data.status).toBe("PENDING");
    expect(updateCall.data.attempts).toBe(2);
  });

  it("fallo en intento 3 → marca FAILED y cuenta en failed", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.syncQueue.findMany).mockResolvedValue([
      { id: "sq-4", productId: "p-4", operation: "update_status", payload: JSON.stringify({ dmId: 20 }), attempts: 2 },
    ] as any);
    mockFetch.mockRejectedValueOnce(new Error("Timeout"));

    const { processSyncQueue } = await import("@/lib/disfraces-mary-sync");
    const result = await processSyncQueue();

    expect(result.failed).toBe(1);
    const updateCall = vi.mocked(db.syncQueue.update).mock.calls[0][0] as any;
    expect(updateCall.data.status).toBe("FAILED");
  });
});
