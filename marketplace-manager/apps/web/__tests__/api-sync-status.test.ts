/**
 * Tests de los endpoints de estado de la cola de sincronización:
 *   GET  /api/sync/status — estado de la cola DM ↔ Publicador (solo ADMIN)
 *   POST /api/sync/status — procesar cola manualmente (solo ADMIN)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const mockDb = {
  syncQueue: {
    count: vi.fn(),
    findMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const mockProcessSyncQueue = vi.fn();
vi.mock("@/lib/disfraces-mary-sync", () => ({
  processSyncQueue: mockProcessSyncQueue,
  syncCreateProduct: vi.fn(),
  syncUpdateProduct: vi.fn(),
}));

const mockGetSyncStatus = vi.fn();
vi.mock("@/lib/store-sync", () => ({
  getSyncStatus: mockGetSyncStatus,
}));

const { GET, POST } = await import("../app/api/sync/status/route");

describe("GET /api/sync/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
    mockDb.syncQueue.count.mockResolvedValue(0);
    mockDb.syncQueue.findMany.mockResolvedValue([]);
    mockGetSyncStatus.mockResolvedValue({
      lastPull: null, lastPush: null,
      totalSynced: 0, pendingSync: 0,
      recentErrors: 0, totalProducts: 0,
    });
  });

  it("retorna conteos y lista de tareas recientes", async () => {
    mockDb.syncQueue.count
      .mockResolvedValueOnce(3) // pending
      .mockResolvedValueOnce(1) // failed
      .mockResolvedValueOnce(42); // done
    mockDb.syncQueue.findMany.mockResolvedValue([
      { id: "sq-1", productId: "p1", operation: "create", status: "PENDING", attempts: 1, lastError: null, createdAt: new Date() },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.pending).toBe(3);
    expect(data.failed).toBe(1);
    expect(data.done).toBe(42);
    expect(data.recent).toHaveLength(1);
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await GET();
    expect(res.status).toBe(401);
    mockAuthenticatedSession("ADMIN");
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const res = await GET();
    expect(res.status).toBe(403);
    mockAuthenticatedSession("ADMIN");
  });
});

describe("POST /api/sync/status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
  });

  it("procesa la cola y retorna el resultado", async () => {
    mockProcessSyncQueue.mockResolvedValue({ processed: 2, failed: 0 });

    const res = await POST();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.processed).toBe(2);
    expect(mockProcessSyncQueue).toHaveBeenCalledOnce();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await POST();
    expect(res.status).toBe(401);
    mockAuthenticatedSession("ADMIN");
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const res = await POST();
    expect(res.status).toBe(403);
  });
});
