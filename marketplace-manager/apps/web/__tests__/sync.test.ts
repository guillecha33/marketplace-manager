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
