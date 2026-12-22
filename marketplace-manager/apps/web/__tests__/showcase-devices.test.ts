/**
 * Tests para las rutas API de dispositivos showcase.
 *
 * Cubre:
 * - GET    /api/showcase/devices           → listar
 * - POST   /api/showcase/devices           → crear
 * - DELETE /api/showcase/devices/[id]      → revocar
 * - PATCH  /api/showcase/devices/[id]      → actualizar nombre / revocar con rotación de token
 * - POST   /api/showcase/devices/[id]/pair → generar código
 * - Permisos: 401 sin sesión
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth, mockUnauthenticated, mockAuthenticatedSession } from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const fakePresentation = { id: "pres-1", name: "Mi televisión", publishedAt: null };
const fakeDevice = {
  id: "dev-1",
  name: "Mi televisión",
  active: false,
  lastSeenAt: null,
  presentationId: "pres-1",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockDb = {
  presentation: {
    findFirst: vi.fn().mockResolvedValue(fakePresentation),
    create: vi.fn().mockResolvedValue(fakePresentation),
  },
  displayDevice: {
    findMany: vi.fn().mockResolvedValue([fakeDevice]),
    findUnique: vi.fn().mockResolvedValue(fakeDevice),
    create: vi.fn().mockResolvedValue(fakeDevice),
    update: vi.fn().mockResolvedValue({ ...fakeDevice, pairingCodeHash: "hash", pairingExpiresAt: new Date() }),
    delete: vi.fn().mockResolvedValue(fakeDevice),
  },
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET: devicesGET, POST: devicesPOST } = await import(
  "../app/api/showcase/devices/route"
);
const { DELETE: deviceDELETE, PATCH: devicePATCH } = await import(
  "../app/api/showcase/devices/[id]/route"
);
const { POST: pairPOST } = await import(
  "../app/api/showcase/devices/[id]/pair/route"
);

function makeReq(url: string, method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("GET /api/showcase/devices — autenticación", () => {
  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await devicesGET(makeReq("/api/showcase/devices"));
    expect(res.status).toBe(401);
  });

  it("retorna lista con sesión", async () => {
    mockAuthenticatedSession();
    const res = await devicesGET(makeReq("/api/showcase/devices"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });

  it("no expone tokenHash ni pairingCodeHash en la lista", async () => {
    mockAuthenticatedSession();
    const res = await devicesGET(makeReq("/api/showcase/devices"));
    const data: Record<string, unknown>[] = await res.json();
    for (const device of data) {
      expect(device).not.toHaveProperty("tokenHash");
      expect(device).not.toHaveProperty("pairingCodeHash");
    }
  });
});

describe("POST /api/showcase/devices — crear dispositivo", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.presentation.findFirst.mockResolvedValue(fakePresentation);
    mockDb.displayDevice.create.mockResolvedValue(fakeDevice);
  });

  it("crea dispositivo con nombre válido", async () => {
    const res = await devicesPOST(makeReq("/api/showcase/devices", "POST", { name: "Sala" }));
    expect(res.status).toBe(201);
    expect(mockDb.displayDevice.create).toHaveBeenCalledOnce();
  });

  it("crea dispositivo inactivo (pending pairing)", async () => {
    const res = await devicesPOST(makeReq("/api/showcase/devices", "POST", { name: "Sala" }));
    expect(res.status).toBe(201);
    expect(mockDb.displayDevice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ active: false }),
      })
    );
  });

  it("retorna 400 sin nombre", async () => {
    const res = await devicesPOST(makeReq("/api/showcase/devices", "POST", {}));
    expect(res.status).toBe(400);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await devicesPOST(makeReq("/api/showcase/devices", "POST", { name: "X" }));
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/showcase/devices/[id] — revocar dispositivo", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.displayDevice.findUnique.mockResolvedValue(fakeDevice);
    mockDb.displayDevice.delete.mockResolvedValue(fakeDevice);
  });

  it("revoca dispositivo existente", async () => {
    const res = await deviceDELETE(
      makeReq("/api/showcase/devices/dev-1", "DELETE"),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(200);
    expect(mockDb.displayDevice.delete).toHaveBeenCalledWith({ where: { id: "dev-1" } });
  });

  it("retorna 404 si no existe", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(null);
    const res = await deviceDELETE(
      makeReq("/api/showcase/devices/no-existe", "DELETE"),
      { params: Promise.resolve({ id: "no-existe" }) }
    );
    expect(res.status).toBe(404);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await deviceDELETE(
      makeReq("/api/showcase/devices/dev-1", "DELETE"),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(401);
  });
});

describe("PATCH /api/showcase/devices/[id] — actualizar dispositivo", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.displayDevice.findUnique.mockResolvedValue(fakeDevice);
    mockDb.displayDevice.update.mockResolvedValue({ ...fakeDevice, name: "Nuevo nombre" });
  });

  it("actualiza el nombre del dispositivo", async () => {
    const res = await devicePATCH(
      makeReq("/api/showcase/devices/dev-1", "PATCH", { name: "Nuevo nombre" }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.name).toBe("Nuevo nombre");
  });

  it("al revocar (active=false), rota el tokenHash e invalida datos de pairing", async () => {
    mockDb.displayDevice.update.mockResolvedValue({ ...fakeDevice, active: false });

    await devicePATCH(
      makeReq("/api/showcase/devices/dev-1", "PATCH", { active: false }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const updateCall = mockDb.displayDevice.update.mock.calls[0][0];
    // tokenHash se rota (nuevo valor aleatorio)
    expect(updateCall.data.tokenHash).toBeDefined();
    expect(typeof updateCall.data.tokenHash).toBe("string");
    expect(updateCall.data.tokenHash.length).toBeGreaterThan(0);
    // Datos de emparejamiento se limpian
    expect(updateCall.data.pairingCodeHash).toBeNull();
    expect(updateCall.data.pairingExpiresAt).toBeNull();
    expect(updateCall.data.pairingAttempts).toBe(0);
    expect(updateCall.data.pairingLockedUntil).toBeNull();
  });

  it("al reactivar (active=true), no rota el tokenHash", async () => {
    mockDb.displayDevice.update.mockResolvedValue({ ...fakeDevice, active: true });

    await devicePATCH(
      makeReq("/api/showcase/devices/dev-1", "PATCH", { active: true }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const updateCall = mockDb.displayDevice.update.mock.calls[0][0];
    // No debe incluir rotación de token
    expect(updateCall.data.tokenHash).toBeUndefined();
    expect(updateCall.data.pairingCodeHash).toBeUndefined();
  });

  it("retorna 404 si el dispositivo no existe", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(null);

    const res = await devicePATCH(
      makeReq("/api/showcase/devices/no-existe", "PATCH", { name: "Test" }),
      { params: Promise.resolve({ id: "no-existe" }) }
    );
    expect(res.status).toBe(404);
  });

  it("retorna 400 con nombre vacío", async () => {
    const res = await devicePATCH(
      makeReq("/api/showcase/devices/dev-1", "PATCH", { name: "" }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(400);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await devicePATCH(
      makeReq("/api/showcase/devices/dev-1", "PATCH", { name: "Test" }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(401);
  });
});

describe("POST /api/showcase/devices/[id]/pair — generar código", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.displayDevice.findUnique.mockResolvedValue(fakeDevice);
    mockDb.displayDevice.update.mockResolvedValue({
      ...fakeDevice,
      pairingCodeHash: "hash",
      pairingExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
  });

  it("genera código de 8 dígitos", async () => {
    const res = await pairPOST(
      makeReq("/api/showcase/devices/dev-1/pair", "POST"),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.code).toMatch(/^\d{8}$/);
  });

  it("devuelve expiresAt en el futuro", async () => {
    const res = await pairPOST(
      makeReq("/api/showcase/devices/dev-1/pair", "POST"),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    const data = await res.json();
    expect(new Date(data.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("almacena pairingCodeHash — no el código en texto plano", async () => {
    await pairPOST(
      makeReq("/api/showcase/devices/dev-1/pair", "POST"),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    // La actualización en BD debe usar pairingCodeHash, no el código original
    const updateCall = mockDb.displayDevice.update.mock.calls[0][0];
    expect(updateCall.data).toHaveProperty("pairingCodeHash");
    expect(updateCall.data).not.toHaveProperty("pairingCode");
  });

  it("retorna 404 si el dispositivo no existe", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(null);
    const res = await pairPOST(
      makeReq("/api/showcase/devices/no-existe/pair", "POST"),
      { params: Promise.resolve({ id: "no-existe" }) }
    );
    expect(res.status).toBe(404);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await pairPOST(
      makeReq("/api/showcase/devices/dev-1/pair", "POST"),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(401);
  });
});
