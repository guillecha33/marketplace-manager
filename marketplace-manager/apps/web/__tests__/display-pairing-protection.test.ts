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

  it("dos peticiones concurrentes con código incorrecto no superan el límite", async () => {
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const device = { ...deviceWithCode(codeHash, 4), pairingExpiresAt: expiresAt };

    // Ambas ven pairingAttempts=4 (5º intento)
    mockDb.displayDevice.findFirst
      .mockResolvedValueOnce(device)
      .mockResolvedValueOnce(device);

    // Primera: WHERE(id, codeHash, expiresAt, attempts=4) → count=1
    // Segunda: WHERE(id, codeHash, expiresAt, attempts=4) → count=0 (ya modificado)
    mockDb.displayDevice.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const [res1, res2] = await Promise.all([
      pairPOST(makePairReq("11111111", "dev-1", "10.3.0.1")),
      pairPOST(makePairReq("11111111", "dev-1", "10.3.0.2")),
    ]);

    expect(res1.status).toBe(400);
    expect(res2.status).toBe(400);

    // El WHERE del fallo incluye hash y expiración para anclar al código leído
    const calls = mockDb.displayDevice.updateMany.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0].where.pairingCodeHash).toBe(codeHash);
    expect(calls[0][0].where.pairingExpiresAt).toEqual(expiresAt);
    expect(calls[0][0].where.pairingAttempts).toBe(4);
    expect(calls[1][0].where.pairingAttempts).toBe(4);
  });

  it("dos peticiones concurrentes con código correcto: solo una consuma el código", async () => {
    const { code, codeHash } = generatePairingCode();

    mockDb.displayDevice.findFirst
      .mockResolvedValueOnce(deviceWithCode(codeHash, 0))
      .mockResolvedValueOnce(deviceWithCode(codeHash, 0));

    // Primera: WHERE completo → count=1 (consume el código)
    // Segunda: WHERE completo → count=0 (ya fue consumido)
    mockDb.displayDevice.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const [res1, res2] = await Promise.all([
      pairPOST(makePairReq(code, "dev-1", "10.3.0.3")),
      pairPOST(makePairReq(code, "dev-1", "10.3.0.4")),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 400]);
  });

  it("pairing exitoso: WHERE del consumo incluye todas las condiciones de seguridad", async () => {
    const { code, codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...deviceWithCode(codeHash, 2),
      pairingExpiresAt: expiresAt,
    });
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });

    const res = await pairPOST(makePairReq(code, "dev-1", "10.3.0.5"));
    expect(res.status).toBe(200);

    const updateCall = mockDb.displayDevice.updateMany.mock.calls[0][0];
    // Data
    expect(updateCall.data.pairingAttempts).toBe(0);
    expect(updateCall.data.pairingLockedUntil).toBeNull();
    expect(updateCall.data.pairingCodeHash).toBeNull();
    expect(updateCall.data.active).toBe(true);
    // WHERE — todas las condiciones de seguridad presentes
    expect(updateCall.where.pairingCodeHash).toBe(codeHash);     // código no regenerado
    // Expiración: AND con ancla exacta al valor leído Y comprobación de futuro
    expect(updateCall.where.AND).toEqual(
      expect.arrayContaining([
        { pairingExpiresAt: expiresAt },                              // ancla exacta al valor leído
        { pairingExpiresAt: { gt: expect.any(Date) } },               // debe seguir siendo futuro
      ])
    );
    expect(updateCall.where.pairingAttempts).toEqual({ lt: 5 }); // sin 5º intento concurrente
    expect(updateCall.where.active).toBe(false);                  // dispositivo no vinculado ya
    expect(updateCall.where.OR).toBeDefined();                    // sin bloqueo activo
  });

  it("petición con código antiguo no contamina código recién generado (regeneración concurrente)", async () => {
    const { codeHash: oldHash } = generatePairingCode();
    const { codeHash: newHash } = generatePairingCode();

    const oldExpiresAt = new Date(Date.now() + 9 * 60 * 1000);
    const newExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    // 1ª lectura: la petición vio el código antiguo
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      id: "dev-1",
      name: "Mi TV",
      active: false,
      pairingCodeHash: oldHash,
      pairingExpiresAt: oldExpiresAt,
      pairingAttempts: 1,
      pairingLockedUntil: null,
      tokenHash: "",
    });

    // Entre la lectura y el write, el admin generó un código nuevo → count=0.
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 0 });

    // 2ª lectura (re-read del retry): el admin ya actualizó el código
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      pairingCodeHash: newHash,
      pairingExpiresAt: newExpiresAt,
      pairingAttempts: 0,
      pairingLockedUntil: null,
    });

    const res = await pairPOST(makePairReq("11111111", "dev-1", "10.3.0.6"));
    expect(res.status).toBe(400);

    const call = mockDb.displayDevice.updateMany.mock.calls[0][0];
    // El WHERE apunta al código ANTIGUO — no al nuevo
    expect(call.where.pairingCodeHash).toBe(oldHash);
    expect(call.where.pairingExpiresAt).toEqual(oldExpiresAt);
    // El loop se detuvo al detectar cambio de código: solo 1 llamada a updateMany
    expect(mockDb.displayDevice.updateMany).toHaveBeenCalledTimes(1);
  });

  it("petición con código correcto antiguo rechazada si el admin regeneró (count=0 → no vincula)", async () => {
    // La petición leyó y verificó el código antiguo correctamente,
    // pero el admin regeneró el código antes del write de consumo.
    const { code, codeHash: oldHash } = generatePairingCode();
    const oldExpiresAt = new Date(Date.now() + 9 * 60 * 1000);

    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      name: "Mi TV",
      active: false,
      pairingCodeHash: oldHash,
      pairingExpiresAt: oldExpiresAt,
      pairingAttempts: 0,
      pairingLockedUntil: null,
      tokenHash: "",
    });

    // El admin cambió pairingCodeHash → el WHERE (pairingCodeHash=oldHash) no coincide → count=0
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 0 });

    const res = await pairPOST(makePairReq(code, "dev-1", "10.3.0.7"));
    // count=0 → no se concede la vinculación
    expect(res.status).toBe(400);
  });

  it("código correcto concurrente con 5º intento incorrecto: { lt: 5 } en WHERE rechaza si ya llegó a 5", async () => {
    // Escenario: el 5º intento incorrecto fue aplicado concurrentemente
    // (pairingAttempts pasó a 5 en BD). La petición con código correcto leyó
    // el estado anterior (pairingAttempts=0). El WHERE del consumo incluye
    // { pairingAttempts: { lt: 5 } } → si ya es 5, count=0 → no vincula.
    const { code, codeHash } = generatePairingCode();
    mockDb.displayDevice.findFirst.mockResolvedValue(deviceWithCode(codeHash, 0));

    // BD ahora tiene pairingAttempts=5 → WHERE { lt: 5 } no coincide
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 0 });

    const res = await pairPOST(makePairReq(code, "dev-1", "10.3.0.8"));
    expect(res.status).toBe(400);

    const call = mockDb.displayDevice.updateMany.mock.calls[0][0];
    // Confirmar que la guarda { lt: 5 } está presente en el WHERE del consumo
    expect(call.where.pairingAttempts).toEqual({ lt: 5 });
  });
});

// ── Tests: CAS retry loop ──────────────────────────────────────────────────────

describe("POST /api/display/pair — CAS retry loop (intentos concurrentes)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue({});
  });

  it("CAS retry: fallo de CAS reinicia con attempts actualizado (petición concurrente ganó)", async () => {
    // Escenario: 2 peticiones concurrentes incorrectas leen pairingAttempts=0.
    // La primera gana el CAS → incrementa a 1. La segunda recibe count=0,
    // re-lee, ve que solo cambiaron los attempts (mismo hash/expiración) → reintenta.
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    // Lectura inicial: pairingAttempts=0
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      ...deviceWithCode(codeHash, 0),
      pairingExpiresAt: expiresAt,
    });

    // 1er updateMany: CAS falla (otra petición concurrente ganó)
    mockDb.displayDevice.updateMany.mockResolvedValueOnce({ count: 0 });

    // Re-lectura: mismo código, pairingAttempts ahora es 1
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      pairingCodeHash: codeHash,
      pairingExpiresAt: expiresAt,
      pairingAttempts: 1,
      pairingLockedUntil: null,
    });

    // 2do updateMany: retry con attempts=1 — ahora tiene éxito
    mockDb.displayDevice.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await pairPOST(makePairReq("11111111", "dev-1", "10.4.0.1"));
    expect(res.status).toBe(400); // código incorrecto → 400, pero intento fue contado

    // 2 llamadas a updateMany: primera falló, segunda (retry) tuvo éxito
    expect(mockDb.displayDevice.updateMany).toHaveBeenCalledTimes(2);

    const calls = mockDb.displayDevice.updateMany.mock.calls;
    // Primera con attempts=0 (valor leído originalmente)
    expect(calls[0][0].where.pairingAttempts).toBe(0);
    // Segunda con attempts=1 (valor del re-read)
    expect(calls[1][0].where.pairingAttempts).toBe(1);
  });

  it("CAS retry: se detiene si el código fue regenerado durante el re-read", async () => {
    // Escenario: entre la lectura y el write, el admin generó un código nuevo.
    // El re-read detecta hash/expiración distintos → el retry se detiene para
    // no contaminar el nuevo código con una petición iniciada bajo la generación anterior.
    const { codeHash: oldHash } = generatePairingCode();
    const { codeHash: newHash } = generatePairingCode();
    const oldExpiresAt = new Date(Date.now() + 9 * 60 * 1000);
    const newExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    // Petición leyó el código antiguo
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      id: "dev-1",
      name: "Mi TV",
      active: false,
      pairingCodeHash: oldHash,
      pairingExpiresAt: oldExpiresAt,
      pairingAttempts: 0,
      pairingLockedUntil: null,
      tokenHash: "",
    });

    // 1er updateMany: falla porque el admin regeneró el código (hash en BD es newHash)
    mockDb.displayDevice.updateMany.mockResolvedValueOnce({ count: 0 });

    // Re-lectura: código regenerado — hash y expiración distintos
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      pairingCodeHash: newHash,
      pairingExpiresAt: newExpiresAt,
      pairingAttempts: 0,
      pairingLockedUntil: null,
    });

    const res = await pairPOST(makePairReq("11111111", "dev-1", "10.4.0.2"));
    expect(res.status).toBe(400);

    // Solo 1 llamada a updateMany: se detuvo al detectar código nuevo, no reintentó
    expect(mockDb.displayDevice.updateMany).toHaveBeenCalledTimes(1);
    // El único WHERE apuntaba al código ANTIGUO
    expect(mockDb.displayDevice.updateMany.mock.calls[0][0].where.pairingCodeHash).toBe(oldHash);
  });

  it("CAS retry: se detiene si el re-read ya muestra bloqueo activo", async () => {
    // Escenario: el 5º intento concurrente fue aplicado y ya bloqueó el código.
    // El re-read detecta pairingAttempts>=MAX o pairingLockedUntil activo → parar.
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      ...deviceWithCode(codeHash, 0),
      pairingExpiresAt: expiresAt,
    });

    // 1er updateMany: falla (5º intento concurrente ganó el CAS)
    mockDb.displayDevice.updateMany.mockResolvedValueOnce({ count: 0 });

    // Re-lectura: pairingAttempts=5 y bloqueo activo
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      pairingCodeHash: codeHash,
      pairingExpiresAt: expiresAt,
      pairingAttempts: 5,
      pairingLockedUntil: expiresAt, // bloqueado hasta la expiración
    });

    const res = await pairPOST(makePairReq("11111111", "dev-1", "10.4.0.3"));
    expect(res.status).toBe(400);

    // Solo 1 intento: detectó bloqueo en re-read y no reintentó
    expect(mockDb.displayDevice.updateMany).toHaveBeenCalledTimes(1);
  });

  it("CAS retry: ancla de hash y expiración preservadas en cada retry", async () => {
    // Verificar que cada iteración del retry usa los mismos pairingCodeHash/pairingExpiresAt
    // del dispositivo leído originalmente (no los del re-read), excepto para pairingAttempts.
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      ...deviceWithCode(codeHash, 0),
      pairingExpiresAt: expiresAt,
    });

    // 1er updateMany: falla
    mockDb.displayDevice.updateMany.mockResolvedValueOnce({ count: 0 });

    // Re-lectura: mismo código, attempts=2 (dos peticiones lo incrementaron ya)
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      pairingCodeHash: codeHash,
      pairingExpiresAt: expiresAt,
      pairingAttempts: 2,
      pairingLockedUntil: null,
    });

    // 2do updateMany: tiene éxito
    mockDb.displayDevice.updateMany.mockResolvedValueOnce({ count: 1 });

    await pairPOST(makePairReq("11111111", "dev-1", "10.4.0.4"));

    const calls = mockDb.displayDevice.updateMany.mock.calls;
    expect(calls).toHaveLength(2);

    // Ambas llamadas anclan al mismo codeHash y expiresAt del dispositivo original
    expect(calls[0][0].where.pairingCodeHash).toBe(codeHash);
    expect(calls[0][0].where.pairingExpiresAt).toEqual(expiresAt);
    expect(calls[1][0].where.pairingCodeHash).toBe(codeHash);
    expect(calls[1][0].where.pairingExpiresAt).toEqual(expiresAt);

    // Pero pairingAttempts difiere: 0 en la primera, 2 en la segunda (valor del re-read)
    expect(calls[0][0].where.pairingAttempts).toBe(0);
    expect(calls[1][0].where.pairingAttempts).toBe(2);
  });
});
