/**
 * Tests para:
 * - GET /api/sync/logs (paginación, filtros, auth)
 * - POST /api/sync/pull (auth, éxito, error 502)
 * - POST /api/sync/push (auth, productId, all, body inválido, error 502)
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
  syncLog: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const mockPullFromStore = vi.fn();
const mockPushToStore = vi.fn();
const mockPushAllUnsynced = vi.fn();
vi.mock("@/lib/store-sync", () => ({
  pullFromStore: (...args: unknown[]) => mockPullFromStore(...args),
  pushToStore: (...args: unknown[]) => mockPushToStore(...args),
  pushAllUnsynced: (...args: unknown[]) => mockPushAllUnsynced(...args),
}));

const { GET: syncLogsGET } = await import("../app/api/sync/logs/route");
const { POST: syncPullPOST } = await import("../app/api/sync/pull/route");
const { POST: syncPushPOST } = await import("../app/api/sync/push/route");

// ─── GET /api/sync/logs ────────────────────────────────────────────────────

describe("GET /api/sync/logs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/sync/logs");
    const res = await syncLogsGET(req);
    expect(res.status).toBe(401);
  });

  it("CATALOG_MANAGER → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/sync/logs");
    const res = await syncLogsGET(req);
    expect(res.status).toBe(403);
  });

  it("retorna logs paginados", async () => {
    mockDb.syncLog.findMany.mockResolvedValue([
      { id: "sl1", direction: "pull", operation: "import", status: "success" },
    ]);
    mockDb.syncLog.count.mockResolvedValue(1);
    const req = new NextRequest("http://localhost/api/sync/logs");
    const res = await syncLogsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("logs");
    expect(data).toHaveProperty("total", 1);
    expect(data).toHaveProperty("page", 1);
    expect(data).toHaveProperty("totalPages", 1);
  });

  it("filtra por direction y operation", async () => {
    mockDb.syncLog.findMany.mockResolvedValue([]);
    mockDb.syncLog.count.mockResolvedValue(0);
    const req = new NextRequest(
      "http://localhost/api/sync/logs?direction=pull&operation=import"
    );
    await syncLogsGET(req);
    expect(mockDb.syncLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { direction: "pull", operation: "import" },
      })
    );
  });

  it("respeta page y pageSize", async () => {
    mockDb.syncLog.findMany.mockResolvedValue([]);
    mockDb.syncLog.count.mockResolvedValue(100);
    const req = new NextRequest(
      "http://localhost/api/sync/logs?page=3&pageSize=10"
    );
    await syncLogsGET(req);
    expect(mockDb.syncLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 20,
        take: 10,
      })
    );
  });
});

// ─── POST /api/sync/pull ───────────────────────────────────────────────────

describe("POST /api/sync/pull", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await syncPullPOST();
    expect(res.status).toBe(401);
  });

  it("CATALOG_MANAGER → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const res = await syncPullPOST();
    expect(res.status).toBe(403);
  });

  it("pull exitoso retorna resultado", async () => {
    mockPullFromStore.mockResolvedValue({ created: 2, updated: 1, errors: [] });
    const res = await syncPullPOST();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.created).toBe(2);
    expect(data.updated).toBe(1);
  });

  it("error en pullFromStore → 502", async () => {
    mockPullFromStore.mockRejectedValue(new Error("Connection refused"));
    const res = await syncPullPOST();
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.error).toBe("Connection refused");
  });
});

// ─── POST /api/sync/push ───────────────────────────────────────────────────

describe("POST /api/sync/push", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1" }),
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(401);
  });

  it("CATALOG_MANAGER → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1" }),
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(403);
  });

  it("push con productId", async () => {
    mockPushToStore.mockResolvedValue({ pushed: true, storeId: 42 });
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1" }),
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(200);
    expect(mockPushToStore).toHaveBeenCalledWith("p1");
  });

  it("push con all:true", async () => {
    mockPushAllUnsynced.mockResolvedValue({ pushed: 3, errors: [] });
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(200);
    expect(mockPushAllUnsynced).toHaveBeenCalled();
  });

  it("sin productId ni all → 400", async () => {
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(400);
  });

  it("body JSON inválido → 400", async () => {
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not-json",
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(400);
  });

  it("error en pushToStore → 502", async () => {
    mockPushToStore.mockRejectedValue(new Error("API timeout"));
    const req = new NextRequest("http://localhost/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: "p1" }),
    });
    const res = await syncPushPOST(req);
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.error).toBe("API timeout");
  });
});
