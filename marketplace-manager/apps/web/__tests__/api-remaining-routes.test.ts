/**
 * Tests de los endpoints restantes sin cobertura:
 *   GET    /api/groups/[id]                    — detalle de grupo con listings
 *   PUT    /api/groups/[id]                    — actualizar grupo
 *   DELETE /api/groups/[id]                    — eliminar grupo
 *   POST   /api/listings/[id]/share            — compartir listing con grupo
 *   GET    /api/admin/storage-cleanup          — listar tareas de limpieza (ADMIN)
 *   POST   /api/admin/storage-cleanup          — procesar limpiezas pendientes (ADMIN)
 *   GET    /api/admin/storage-cleanup/reconcile — informe de auditoría (ADMIN)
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
  group: { findUnique: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  listing: { findUnique: vi.fn() },
  listingGroup: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  pendingStorageCleanup: { findMany: vi.fn() },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const mockRunPendingCleanups = vi.fn();
vi.mock("@/lib/storage-cleanup", () => ({
  runPendingCleanups: mockRunPendingCleanups,
  reconcileStorage: vi.fn().mockResolvedValue([]),
}));

const { GET: groupByIdGET, PUT: groupByIdPUT, DELETE: groupByIdDELETE } = await import("../app/api/groups/[id]/route");
const { POST: listingSharePOST } = await import("../app/api/listings/[id]/share/route");
const { GET: storageGET, POST: storagePOST } = await import(
  "../app/api/admin/storage-cleanup/route"
);
const { GET: reconcileGET } = await import(
  "../app/api/admin/storage-cleanup/reconcile/route"
);

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/groups/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/groups/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("retorna grupo con sus listings", async () => {
    mockDb.group.findUnique.mockResolvedValue({
      id: "g1", name: "Grupo DM", active: true, listings: [],
    });

    const req = new NextRequest("http://localhost/api/groups/g1");
    const res = await groupByIdGET(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe("Grupo DM");
  });

  it("grupo no encontrado → 404", async () => {
    mockDb.group.findUnique.mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/groups/no-existe");
    const res = await groupByIdGET(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/groups/g1");
    const res = await groupByIdGET(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/groups/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("PUT /api/groups/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("actualiza nombre y ciudad → 200", async () => {
    mockDb.group.update.mockResolvedValue({
      id: "g1", name: "Nuevo Nombre", city: "Culiacán", active: true,
    });
    const req = new NextRequest("http://localhost/api/groups/g1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nuevo Nombre", city: "Culiacán" }),
    });
    const res = await groupByIdPUT(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe("Nuevo Nombre");
  });

  it("toggle active → 200", async () => {
    mockDb.group.update.mockResolvedValue({ id: "g1", active: false });
    const req = new NextRequest("http://localhost/api/groups/g1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    });
    const res = await groupByIdPUT(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(200);
    expect(mockDb.group.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ active: false }) })
    );
  });

  it("fbUrl inválida → 400", async () => {
    const req = new NextRequest("http://localhost/api/groups/g1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fbUrl: "no-es-url" }),
    });
    const res = await groupByIdPUT(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(400);
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/groups/g1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "X" }),
    });
    const res = await groupByIdPUT(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/groups/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("DELETE /api/groups/[id]", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("elimina grupo → 200", async () => {
    mockDb.group.deleteMany.mockResolvedValue({ count: 1 });
    const req = new NextRequest("http://localhost/api/groups/g1", { method: "DELETE" });
    const res = await groupByIdDELETE(req, { params: Promise.resolve({ id: "g1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
  });

  it("grupo no encontrado → 404", async () => {
    mockDb.group.deleteMany.mockResolvedValue({ count: 0 });
    const req = new NextRequest("http://localhost/api/groups/no-existe", { method: "DELETE" });
    const res = await groupByIdDELETE(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/listings/[id]/share
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/listings/[id]/share", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockDb.listing.findUnique.mockResolvedValue({ id: "lst-1" });
    mockDb.group.findUnique.mockResolvedValue({ id: "g1" });
    mockDb.listingGroup.findFirst.mockResolvedValue(null); // no existe aún
    mockDb.listingGroup.create.mockResolvedValue({
      id: "lg-1", listingId: "lst-1", groupId: "g1", status: "SHARED",
    });
  });

  it("comparte listing con grupo → 201", async () => {
    const req = new NextRequest("http://localhost/api/listings/lst-1/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: "g1" }),
    });

    const res = await listingSharePOST(req, { params: Promise.resolve({ id: "lst-1" }) });
    expect(res.status).toBe(201);
    expect(mockDb.listingGroup.create).toHaveBeenCalled();
  });

  it("si ya compartido → actualiza sharedAt (upsert)", async () => {
    mockDb.listingGroup.findFirst.mockResolvedValue({ id: "lg-existing" });
    mockDb.listingGroup.update.mockResolvedValue({ id: "lg-existing", status: "SHARED" });

    const req = new NextRequest("http://localhost/api/listings/lst-1/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: "g1" }),
    });

    const res = await listingSharePOST(req, { params: Promise.resolve({ id: "lst-1" }) });
    expect(res.status).toBe(201);
    expect(mockDb.listingGroup.update).toHaveBeenCalled();
    expect(mockDb.listingGroup.create).not.toHaveBeenCalled();
  });

  it("listing no encontrado → 404", async () => {
    mockDb.listing.findUnique.mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/listings/no-existe/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: "g1" }),
    });

    const res = await listingSharePOST(req, { params: Promise.resolve({ id: "no-existe" }) });
    expect(res.status).toBe(404);
  });

  it("grupo no encontrado → 404", async () => {
    mockDb.group.findUnique.mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/listings/lst-1/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: "no-existe" }),
    });

    const res = await listingSharePOST(req, { params: Promise.resolve({ id: "lst-1" }) });
    expect(res.status).toBe(404);
  });

  it("sin groupId → 400", async () => {
    const req = new NextRequest("http://localhost/api/listings/lst-1/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await listingSharePOST(req, { params: Promise.resolve({ id: "lst-1" }) });
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/storage-cleanup
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/admin/storage-cleanup", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession("ADMIN"); });

  it("retorna summary + tasks", async () => {
    mockDb.pendingStorageCleanup.findMany.mockResolvedValue([
      { resolvedAt: null, attempts: 0, maxAttempts: 3, claimedAt: null },
      { resolvedAt: new Date(), attempts: 1, maxAttempts: 3, claimedAt: null },
    ]);

    const req = new NextRequest("http://localhost/api/admin/storage-cleanup");
    const res = await storageGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.summary.total).toBe(2);
    expect(data.summary.resolved).toBe(1);
    expect(data.summary.pending).toBe(1);
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/admin/storage-cleanup");
    const res = await storageGET(req);
    expect(res.status).toBe(403);
    mockAuthenticatedSession("ADMIN");
  });
});

describe("POST /api/admin/storage-cleanup", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession("ADMIN"); });

  it("ejecuta limpiezas y retorna resultado", async () => {
    mockRunPendingCleanups.mockResolvedValue({ processed: 3, errors: 0 });
    const req = new NextRequest("http://localhost/api/admin/storage-cleanup", { method: "POST" });
    const res = await storagePOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.processed).toBe(3);
    expect(mockRunPendingCleanups).toHaveBeenCalledOnce();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/storage-cleanup/reconcile
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/admin/storage-cleanup/reconcile", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession("ADMIN"); });

  it("retorna informe de huérfanos", async () => {
    const { reconcileStorage } = await import("@/lib/storage-cleanup");
    vi.mocked(reconcileStorage).mockResolvedValue([
      {
        provider: "local",
        listSupported: true,
        scanned: 2,
        referenced: 1,
        pendingCleanup: 0,
        orphans: [{ key: "p1/foto.jpg", provider: "local", ageMs: 90000, safeToDelete: true }],
      },
    ]);

    const req = new NextRequest("http://localhost/api/admin/storage-cleanup/reconcile");
    const res = await reconcileGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.summary.totalOrphans).toBe(1);
    expect(data.summary.safeToDeleteCount).toBe(1);
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/admin/storage-cleanup/reconcile");
    const res = await reconcileGET(req);
    expect(res.status).toBe(403);
  });
});
