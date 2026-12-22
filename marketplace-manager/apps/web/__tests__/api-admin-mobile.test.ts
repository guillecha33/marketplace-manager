/**
 * Tests de los endpoints de administración de dispositivos móviles:
 *   POST   /api/admin/mobile/pair-code          — generar código de emparejamiento
 *   GET    /api/admin/mobile/devices             — listar dispositivos
 *   PATCH  /api/admin/mobile/devices/[id]        — revocar/restaurar dispositivo
 *   DELETE /api/admin/mobile/devices/[id]        — eliminar dispositivo permanentemente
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
  mobilePairCode: {
    deleteMany: vi.fn(),
    create: vi.fn(),
  },
  mobileDevice: {
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// Importar después de los mocks
const { POST: pairCodePOST } = await import("../app/api/admin/mobile/pair-code/route");
const { GET: devicesGET } = await import("../app/api/admin/mobile/devices/route");
const { PATCH: devicePATCH, DELETE: deviceDELETE } = await import(
  "../app/api/admin/mobile/devices/[id]/route"
);

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/admin/mobile/pair-code
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /api/admin/mobile/pair-code", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
    mockDb.mobilePairCode.deleteMany.mockResolvedValue({ count: 0 });
    mockDb.mobilePairCode.create.mockResolvedValue({});
  });

  it("ADMIN genera código → 201 con code, expiresAt, deviceName", async () => {
    const req = new NextRequest("http://localhost/api/admin/mobile/pair-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceName: "Teléfono de Mary" }),
    });

    const res = await pairCodePOST(req);
    expect(res.status).toBe(201);
    const data = await res.json();

    // El código debe ser 8 dígitos
    expect(typeof data.code).toBe("string");
    expect(data.code).toMatch(/^\d{8}$/);
    expect(data.deviceName).toBe("Teléfono de Mary");
    expect(data.expiresAt).toBeDefined();
  });

  it("sin deviceName → usa nombre por defecto", async () => {
    const req = new NextRequest("http://localhost/api/admin/mobile/pair-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await pairCodePOST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.deviceName).toBe("Dispositivo móvil");
  });

  it("invalida códigos previos no usados antes de crear el nuevo", async () => {
    const req = new NextRequest("http://localhost/api/admin/mobile/pair-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceName: "Test" }),
    });

    await pairCodePOST(req);
    expect(mockDb.mobilePairCode.deleteMany).toHaveBeenCalledOnce();
    const deleteArgs = mockDb.mobilePairCode.deleteMany.mock.calls[0][0].where;
    expect(deleteArgs.usedAt).toBeNull();
    // La invalidación ocurre antes de crear el nuevo código
    const deleteCallOrder = mockDb.mobilePairCode.deleteMany.mock.invocationCallOrder[0];
    const createCallOrder = mockDb.mobilePairCode.create.mock.invocationCallOrder[0];
    expect(deleteCallOrder).toBeLessThan(createCallOrder);
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/admin/mobile/pair-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceName: "Test" }),
    });
    const res = await pairCodePOST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession("ADMIN");
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/admin/mobile/pair-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceName: "Test" }),
    });
    const res = await pairCodePOST(req);
    expect(res.status).toBe(403);
    mockAuthenticatedSession("ADMIN");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/mobile/devices
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /api/admin/mobile/devices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
  });

  it("retorna lista de dispositivos", async () => {
    mockDb.mobileDevice.findMany.mockResolvedValue([
      { id: "d1", name: "Teléfono", createdAt: new Date(), lastSeenAt: null, revokedAt: null, createdBy: { name: "Admin" } },
    ]);

    const req = new NextRequest("http://localhost/api/admin/mobile/devices");
    const res = await devicesGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].name).toBe("Teléfono");
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/admin/mobile/devices");
    const res = await devicesGET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession("ADMIN");
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/admin/mobile/devices");
    const res = await devicesGET(req);
    expect(res.status).toBe(403);
    mockAuthenticatedSession("ADMIN");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/admin/mobile/devices/[id]
// ─────────────────────────────────────────────────────────────────────────────
describe("PATCH /api/admin/mobile/devices/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
  });

  it("revoca dispositivo → revokedAt definido", async () => {
    const revokedAt = new Date().toISOString();
    mockDb.mobileDevice.update.mockResolvedValue({ id: "d1", name: "Teléfono", revokedAt });

    const req = new NextRequest("http://localhost/api/admin/mobile/devices/d1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revoke: true }),
    });
    const res = await devicePATCH(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.revokedAt).toBe(revokedAt);
  });

  it("dispositivo inexistente → 404", async () => {
    mockDb.mobileDevice.update.mockRejectedValue(new Error("Record not found"));

    const req = new NextRequest("http://localhost/api/admin/mobile/devices/not-found", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revoke: true }),
    });
    const res = await devicePATCH(req, { params: Promise.resolve({ id: "not-found" }) });
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/admin/mobile/devices/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
  });

  it("elimina dispositivo → { deleted: true }", async () => {
    mockDb.mobileDevice.deleteMany.mockResolvedValue({ count: 1 });

    const req = new NextRequest("http://localhost/api/admin/mobile/devices/d1", {
      method: "DELETE",
    });
    const res = await deviceDELETE(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.deleted).toBe(true);
    expect(mockDb.mobileDevice.deleteMany).toHaveBeenCalledWith({ where: { id: "d1" } });
  });

  it("dispositivo inexistente → 404", async () => {
    mockDb.mobileDevice.deleteMany.mockResolvedValue({ count: 0 });

    const req = new NextRequest("http://localhost/api/admin/mobile/devices/not-found", {
      method: "DELETE",
    });
    const res = await deviceDELETE(req, { params: Promise.resolve({ id: "not-found" }) });
    expect(res.status).toBe(404);
  });

  it("rol no ADMIN → 403", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const req = new NextRequest("http://localhost/api/admin/mobile/devices/d1", {
      method: "DELETE",
    });
    const res = await deviceDELETE(req, { params: Promise.resolve({ id: "d1" }) });
    expect(res.status).toBe(403);
  });
});
