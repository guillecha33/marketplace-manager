/**
 * Tests de protección de pairing por dispositivo.
 *
 * Política:
 *   - Máximo 5 intentos fallidos por código vigente.
 *   - Al alcanzar 5 fallos: pairingLockedUntil = pairingExpiresAt.
 *     El bloqueo nunca supera el TTL restante del código.
 *   - Expiración se comprueba ANTES que el bloqueo (lazy reset).
 *   - Código nuevo generado por el admin resetea pairingAttempts y pairingLockedUntil.
 *   - Atomicidad: updateMany con lock optimista (pairingAttempts = valor_leído)
 *     y updateMany con condición sobre pairingCodeHash para el consumo.
 *
 * Nota sobre rate limiting por IP:
 *   El rate limit en memoria es un Map a nivel de módulo; persiste entre tests dentro
 *   del mismo worker de Vitest. Cada test usa una IP distinta (cf-connecting-ip) para
 *   aislar el comportamiento de protección por dispositivo del rate limit por IP.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { generatePairingCode } from "../lib/display-auth";

// ── Mock de BD ─────────────────────────────────────────────────────────────────

const mockDb = {
  displayDevice: {
    findFirst: vi.fn(),
    update: vi.fn().mockResolvedValue({}),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    findUnique: vi.fn(),
  },
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

// Mock de autenticación de admin para el endpoint de generación de código
vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn().mockResolvedValue({ user: { id: "admin-1" } }),
}));

const { POST: pairPOST } = await import("../app/api/display/pair/route");
const { POST: adminPairPOST } = await import(
  "../app/api/showcase/devices/[id]/pair/route"
);

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Crea request para el TV Box con IP única para aislar rate limit. */
function makePairReq(code: string, deviceId = "dev-1", ip = "10.0.0.1") {
  return new NextRequest("http://localhost:3000/api/display/pair", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // IP única por test para evitar que el rate limit en memoria interfiera
      "cf-connecting-ip": ip,
    },
    body: JSON.stringify({ code, deviceId }),
  });
}

function makeAdminPairReq(id = "dev-1") {
  return new NextRequest(
    `http://localhost:3000/api/showcase/devices/${id}/pair`,
    { method: "POST" }
  );
}

/** Dispositivo con código activo y contadores iniciales. */
function deviceWithCode(codeHash: string, pairingAttempts = 0) {
  return {
    id: "dev-1",
    name: "Mi TV",
    active: false,
    pairingCodeHash: codeHash,
    pairingExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    pairingAttempts,
    pairingLockedUntil: null,
    tokenHash: "",
  };
}

// ── Tests: límite de intentos por dispositivo ──────────────────────────────────

describe("POST /api/display/pair — protección por dispositivo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue({});
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });
  });

  it("cinco intentos fallidos devuelven 400 (no bloqueados)", async () => {
    // IP distinta por grupo para aislarlo del rate limit acumulado por otros tests
    const ip = "10.1.0.1";
    const { codeHash } = generatePairingCode();

    for (let attempt = 0; attempt < 5; attempt++) {
      mockDb.displayDevice.findFirst.mockResolvedValueOnce(
        deviceWithCode(codeHash, attempt)
      );
      const res = await pairPOST(makePairReq("11111111", "dev-1", ip));
      expect(res.status).toBe(400);
    }

    // 5 incrementos de intentos realizados vía updateMany
    expect(mockDb.displayDevice.updateMany).toHaveBeenCalledTimes(5);
  });

  it("sexto intento devuelve 429 (código bloqueado)", async () => {
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    // Dispositivo ya bloqueado (pairingLockedUntil en el futuro)
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      pairingCodeHash: "some-hash",
      pairingExpiresAt: expiresAt,
      pairingAttempts: 5,
      pairingLockedUntil: expiresAt,
    });

    const res = await pairPOST(makePairReq("99999999", "dev-1", "10.1.0.2"));
    expect(res.status).toBe(429);
    // No debe incrementar intentos cuando ya está bloqueado
    expect(mockDb.displayDevice.updateMany).not.toHaveBeenCalled();
  });

  it("al alcanzar el quinto fallo, pairingLockedUntil = pairingExpiresAt", async () => {
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...deviceWithCode(codeHash, 4), // 4 intentos previos → 5º activa lock
      pairingExpiresAt: expiresAt,
    });

    await pairPOST(makePairReq("11111111", "dev-1", "10.1.0.3"));

    const updateCall = mockDb.displayDevice.updateMany.mock.calls[0][0];
    // El bloqueo debe igualarse a la expiración del código (no más tiempo)
    expect(updateCall.data.pairingLockedUntil).toEqual(expiresAt);
    expect(updateCall.data.pairingAttempts).toEqual({ increment: 1 });
    // Lock optimista: WHERE pairingAttempts = 4
    expect(updateCall.where.pairingAttempts).toBe(4);
  });

  it("intentos 1-4 no establecen pairingLockedUntil", async () => {
    const ip = "10.1.0.4";
    const { codeHash } = generatePairingCode();

    for (let attempt = 0; attempt < 4; attempt++) {
      mockDb.displayDevice.findFirst.mockResolvedValueOnce(
        deviceWithCode(codeHash, attempt)
      );
      await pairPOST(makePairReq("11111111", "dev-1", ip));

      const updateCall = mockDb.displayDevice.updateMany.mock.calls[attempt][0];
      // No debe establecer bloqueo antes del 5º intento
      expect(updateCall.data.pairingLockedUntil).toBeUndefined();
    }
  });
});

// ── Tests: expiración y reset ──────────────────────────────────────────────────

describe("POST /api/display/pair — expiración", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue({});
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });
  });

  it("código expirado devuelve 400 y hace lazy reset de contadores", async () => {
    // Dispositivo con código expirado hace 1 segundo y contadores sucios
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      pairingCodeHash: "old-hash",
      pairingExpiresAt: new Date(Date.now() - 1000),
      pairingAttempts: 3,
      pairingLockedUntil: new Date(Date.now() - 500),
    });

    const res = await pairPOST(makePairReq("12345678", "dev-1", "10.2.0.1"));
    expect(res.status).toBe(400);

    // La expiración se comprueba ANTES que el bloqueo
    expect(mockDb.displayDevice.updateMany).not.toHaveBeenCalled();
    // Lazy reset: update (fire-and-forget) limpia los contadores
    expect(mockDb.displayDevice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pairingAttempts: 0,
          pairingLockedUntil: null,
        }),
      })
    );
  });

  it("expiración comprobada ANTES que bloqueo: código expirado aunque pairingLockedUntil sea futuro", async () => {
    // Código expirado pero pairingLockedUntil sigue en el futuro
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      pairingCodeHash: "hash",
      pairingExpiresAt: new Date(Date.now() - 1000), // expirado
      pairingAttempts: 5,
      pairingLockedUntil: new Date(Date.now() + 60_000), // lock "futuro"
    });

    const res = await pairPOST(makePairReq("12345678", "dev-1", "10.2.0.2"));
    // Debe devolver 400 (expirado), no 429 (bloqueado)
    expect(res.status).toBe(400);
  });
});

// ── Tests: código nuevo reinicia contadores ────────────────────────────────────

describe("POST /api/showcase/devices/[id]/pair — nuevo código resetea contadores", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.findUnique.mockResolvedValue({
      id: "dev-1",
      name: "Mi TV",
    });
    mockDb.displayDevice.update.mockResolvedValue({});
  });

  it("generar nuevo código resetea pairingAttempts y pairingLockedUntil", async () => {
    const res = await adminPairPOST(makeAdminPairReq("dev-1"), {
      params: Promise.resolve({ id: "dev-1" }),
    });

    expect(res.status).toBe(200);
    const updateCall = mockDb.displayDevice.update.mock.calls[0][0];
    // Reset aplicado junto con el nuevo código
    expect(updateCall.data.pairingAttempts).toBe(0);
    expect(updateCall.data.pairingLockedUntil).toBeNull();
  });

  it("el nuevo código devuelve 8 dígitos en texto plano para el admin", async () => {
    const res = await adminPairPOST(makeAdminPairReq("dev-1"), {
      params: Promise.resolve({ id: "dev-1" }),
    });

    const data = await res.json();
    expect(data).toHaveProperty("code");
    expect(data.code).toMatch(/^\d{8}$/);
    expect(data).toHaveProperty("expiresAt");
    expect(data).toHaveProperty("deviceId", "dev-1");
  });
});

// ── Tests: atomicidad concurrente ──────────────────────────────────────────────

describe("POST /api/display/pair — atomicidad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue({});
  });

  it("dos peticiones concurrentes no superan el límite de intentos", async () => {
    const { codeHash } = generatePairingCode();
    // Ambas peticiones ven pairingAttempts = 4 (5º intento)
    mockDb.displayDevice.findFirst
      .mockResolvedValueOnce(deviceWithCode(codeHash, 4))
      .mockResolvedValueOnce(deviceWithCode(codeHash, 4));

    // Primera petición: lock optimista (pairingAttempts=4) → count=1
    // Segunda petición: lock optimista (pairingAttempts=4) → count=0 (ya fue modificado)
    mockDb.displayDevice.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const [res1, res2] = await Promise.all([
      pairPOST(makePairReq("11111111", "dev-1", "10.3.0.1")),
      pairPOST(makePairReq("11111111", "dev-1", "10.3.0.2")),
    ]);

    // Ambas devuelven 400 (código incorrecto) — ninguna devuelve 500
    expect(res1.status).toBe(400);
    expect(res2.status).toBe(400);

    // Ambos updateMany usaron el mismo lock optimista
    const calls = mockDb.displayDevice.updateMany.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0].where.pairingAttempts).toBe(4);
    expect(calls[1][0].where.pairingAttempts).toBe(4);
  });

  it("dos peticiones concurrentes con código correcto: solo una consuma el código", async () => {
    const { code, codeHash } = generatePairingCode();

    mockDb.displayDevice.findFirst
      .mockResolvedValueOnce(deviceWithCode(codeHash, 0))
      .mockResolvedValueOnce(deviceWithCode(codeHash, 0));

    // Primera: updateMany con pairingCodeHash → count=1 (consume el código)
    // Segunda: updateMany con pairingCodeHash → count=0 (ya fue consumido)
    mockDb.displayDevice.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const [res1, res2] = await Promise.all([
      pairPOST(makePairReq(code, "dev-1", "10.3.0.3")),
      pairPOST(makePairReq(code, "dev-1", "10.3.0.4")),
    ]);

    // Solo una petición tiene éxito
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 400]);
  });

  it("pairing exitoso: contadores reseteados en la misma operación atómica", async () => {
    const { code, codeHash } = generatePairingCode();
    mockDb.displayDevice.findFirst.mockResolvedValue(deviceWithCode(codeHash, 2));
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });

    const res = await pairPOST(makePairReq(code, "dev-1", "10.3.0.5"));
    expect(res.status).toBe(200);

    const updateCall = mockDb.displayDevice.updateMany.mock.calls[0][0];
    expect(updateCall.data.pairingAttempts).toBe(0);
    expect(updateCall.data.pairingLockedUntil).toBeNull();
    expect(updateCall.data.pairingCodeHash).toBeNull();
    expect(updateCall.data.active).toBe(true);
    // La condición usa codeHash para prevenir doble consumo concurrente
    expect(updateCall.where.pairingCodeHash).toBe(codeHash);
  });
});
