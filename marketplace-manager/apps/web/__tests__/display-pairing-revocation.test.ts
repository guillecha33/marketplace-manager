/**
 * Tests de revocación segura de dispositivos.
 *
 * Verifica que PATCH { active: false }:
 *   1. Limpia atómicamente todos los datos de emparejamiento pendientes.
 *   2. Rota el tokenHash — invalida cualquier cookie que el TV Box ya tenga.
 *
 * Esto impide que:
 *   - Un código vigente vincule un dispositivo ya revocado.
 *   - Un PATCH { active: true } sin nuevo pairing rehabilite la autenticación.
 *
 * Casos cubiertos:
 *   A. Revocación limpia pairingCodeHash y campos relacionados.
 *   B. Revocación rota tokenHash (nuevo valor diferente al original).
 *   C. PATCH active=true sin pairing → no recupera el token antiguo (tokenHash rotado).
 *   D. PATCH name sin active → NO toca campos de pairing ni tokenHash.
 *   E. PATCH active=true → no limpia campos de pairing.
 *   F. Carrera concurrente: pairing en vuelo + revocación → pairing rechazado.
 *   G. Pairing completado antes de revocación → token posterior rechazado.
 *   H. Playlist con token antiguo tras revocación → 401.
 *   I. DELETE dispositivo → elimina permanentemente.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { hashPairingCode } from "../lib/display-auth";

// ── Mock de BD ─────────────────────────────────────────────────────────────────

const mockDb = {
  displayDevice: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
  },
};

vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn().mockResolvedValue({ user: { id: "admin-1" } }),
}));

const { PATCH, DELETE } = await import("../app/api/showcase/devices/[id]/route");
const { GET: playlistGET } = await import("../app/api/display/playlist/route");

// ── Helpers ────────────────────────────────────────────────────────────────────

function makePatchRequest(body: Record<string, unknown>, id = "dev-1") {
  return new NextRequest(`http://localhost:3000/api/showcase/devices/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeDeleteRequest(id = "dev-1") {
  return new NextRequest(`http://localhost:3000/api/showcase/devices/${id}`, {
    method: "DELETE",
  });
}

function makePlaylistRequest(cookieToken: string) {
  return new NextRequest("http://localhost:3000/api/display/playlist", {
    method: "GET",
    headers: { Cookie: `display-token=${cookieToken}` },
  });
}

const originalTokenHash = "original-token-hash-sha256-abc123def456";

const deviceWithPendingCode = {
  id: "dev-1",
  name: "TV Sala",
  active: true,
  tokenHash: originalTokenHash,
  pairingCodeHash: "hash-abc123",
  pairingExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
  pairingAttempts: 2,
  pairingLockedUntil: null,
};

const revokedDeviceResult = {
  id: "dev-1",
  name: "TV Sala",
  active: false,
  lastSeenAt: null,
  presentationId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

// ─── A. Limpieza de campos de pairing al revocar ───────────────────────────────

describe("A. revocación limpia campos de pairing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue(revokedDeviceResult);
  });

  it("limpia pairingCodeHash, pairingExpiresAt, pairingAttempts, pairingLockedUntil", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);

    await PATCH(
      makePatchRequest({ active: false }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const updateCall = mockDb.displayDevice.update.mock.calls[0][0];
    expect(updateCall.data).toMatchObject({
      active: false,
      pairingCodeHash: null,
      pairingExpiresAt: null,
      pairingAttempts: 0,
      pairingLockedUntil: null,
    });
  });

  it("también limpia intentos agotados y bloqueo activo", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue({
      ...deviceWithPendingCode,
      pairingAttempts: 5,
      pairingLockedUntil: new Date(Date.now() + 5 * 60 * 1000),
    });

    await PATCH(
      makePatchRequest({ active: false }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const { data } = mockDb.displayDevice.update.mock.calls[0][0];
    expect(data.pairingAttempts).toBe(0);
    expect(data.pairingLockedUntil).toBeNull();
  });

  it("la revocación es atómica: exactamente un UPDATE", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);

    await PATCH(
      makePatchRequest({ active: false }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    expect(mockDb.displayDevice.update).toHaveBeenCalledTimes(1);
  });

  it("retorna 404 si el dispositivo no existe", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(null);

    const res = await PATCH(
      makePatchRequest({ active: false }),
      { params: Promise.resolve({ id: "dev-inexistente" }) }
    );
    expect(res.status).toBe(404);
    expect(mockDb.displayDevice.update).not.toHaveBeenCalled();
  });
});

// ─── B. Rotación de tokenHash en la revocación ────────────────────────────────

describe("B. revocación rota tokenHash — invalida cookie antigua", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue(revokedDeviceResult);
  });

  it("tokenHash se establece a un valor nuevo (no original) en la revocación", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);

    await PATCH(
      makePatchRequest({ active: false }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const { data } = mockDb.displayDevice.update.mock.calls[0][0];
    expect(data.tokenHash).toBeDefined();
    expect(typeof data.tokenHash).toBe("string");
    expect(data.tokenHash).not.toBe(originalTokenHash);
    // El nuevo tokenHash es un SHA-256 de 64 caracteres hex
    expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("dos revocaciones consecutivas generan tokenHash diferentes (aleatorios)", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);

    await PATCH(makePatchRequest({ active: false }), { params: Promise.resolve({ id: "dev-1" }) });
    const hash1 = mockDb.displayDevice.update.mock.calls[0][0].data.tokenHash;

    vi.clearAllMocks();
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);
    mockDb.displayDevice.update.mockResolvedValue(revokedDeviceResult);

    await PATCH(makePatchRequest({ active: false }), { params: Promise.resolve({ id: "dev-1" }) });
    const hash2 = mockDb.displayDevice.update.mock.calls[0][0].data.tokenHash;

    expect(hash1).not.toBe(hash2);
  });
});

// ─── C. PATCH { active: true } sin pairing no rehabilita token antiguo ─────────

describe("C. reactivación directa no rehabilita token antiguo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("PATCH active=true NO incluye tokenHash en el update (no rota ni restaura)", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue({
      ...deviceWithPendingCode,
      active: false,
    });
    mockDb.displayDevice.update.mockResolvedValue({
      ...revokedDeviceResult,
      active: true,
    });

    await PATCH(
      makePatchRequest({ active: true }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const { data } = mockDb.displayDevice.update.mock.calls[0][0];
    // PATCH active=true no toca tokenHash — el DB conserva el valor rotado
    // que se estableció en la revocación anterior. El TV Box no puede autenticarse
    // porque su cookie tiene el token antiguo (hash diferente al rotado).
    expect(data).not.toHaveProperty("tokenHash");
  });
});

// ─── D. PATCH { name } no toca campos de seguridad ────────────────────────────

describe("D. PATCH name no afecta pairing ni tokenHash", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue({
      ...revokedDeviceResult,
      active: true,
      name: "TV Sala Renombrada",
    });
  });

  it("PATCH name no incluye tokenHash, pairingCodeHash, ni otros campos de seguridad", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);

    await PATCH(
      makePatchRequest({ name: "TV Sala Renombrada" }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const { data } = mockDb.displayDevice.update.mock.calls[0][0];
    expect(data).not.toHaveProperty("tokenHash");
    expect(data).not.toHaveProperty("pairingCodeHash");
    expect(data).not.toHaveProperty("pairingExpiresAt");
    expect(data).not.toHaveProperty("pairingAttempts");
    expect(data).not.toHaveProperty("pairingLockedUntil");
    expect(data.name).toBe("TV Sala Renombrada");
  });
});

// ─── E. PATCH active=true no limpia campos de pairing ─────────────────────────

describe("E. PATCH active=true no limpia campos de pairing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue({
      ...revokedDeviceResult,
      active: true,
    });
  });

  it("PATCH active=true no incluye pairingCodeHash ni campos relacionados", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue({
      ...deviceWithPendingCode,
      active: false,
    });

    await PATCH(
      makePatchRequest({ active: true }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const { data } = mockDb.displayDevice.update.mock.calls[0][0];
    expect(data).not.toHaveProperty("pairingCodeHash");
    expect(data).not.toHaveProperty("pairingExpiresAt");
    expect(data).not.toHaveProperty("pairingAttempts");
    expect(data).not.toHaveProperty("pairingLockedUntil");
  });
});

// ─── F. Carrera concurrente: pairing en vuelo + revocación ────────────────────

describe("F. carrera concurrente: pairing rechazado si revocación limpió el código", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  /**
   * Escenario: el TV Box inició el pairing (leyó pairingCodeHash).
   * Mientras su petición procesaba, el admin revocó el dispositivo
   * (pairingCodeHash → null). Cuando el pairing intenta la escritura
   * updateMany WHERE pairingCodeHash=hash123, la condición falla (count=0).
   * El pairing retorna 400.
   */
  it("pairing falla si revocación limpió pairingCodeHash antes del updateMany", async () => {
    // Dispositivo leído por el pairing ANTES de la revocación (tiene código)
    mockDb.displayDevice.findFirst
      .mockResolvedValueOnce({
        id: "dev-1",
        name: "TV Sala",
        pairingCodeHash: "hash-abc123",
        pairingExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        pairingAttempts: 0,
        pairingLockedUntil: null,
      });

    // La revocación llegó primero: el updateMany falla (count=0)
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 0 });

    const { POST: pairPOST } = await import(
      "../app/api/display/pair/route"
    );

    const req = new NextRequest("http://localhost:3000/api/display/pair", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "cf-connecting-ip": "192.168.0.50",
      },
      body: JSON.stringify({ code: "12345678", deviceId: "dev-1" }),
    });

    const res = await pairPOST(req);
    // Código correcto pero la condición CAS falló (revocación ganó la carrera)
    expect(res.status).toBe(400);
  });
});

// ─── G. Pairing completado antes de revocación ────────────────────────────────

describe("G. pairing completado antes de revocación — token posterior rechazado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.displayDevice.update.mockResolvedValue(revokedDeviceResult);
  });

  it("revocación post-pairing genera tokenHash diferente al asignado por el pairing", async () => {
    // Después del pairing, device tiene tokenHash=PAIRING_HASH y active=true
    const tokenHashAfterPairing = "token-hash-set-by-pairing-abc12345";
    mockDb.displayDevice.findUnique.mockResolvedValue({
      ...deviceWithPendingCode,
      tokenHash: tokenHashAfterPairing,
      active: true,
      pairingCodeHash: null, // código ya consumido
    });

    await PATCH(
      makePatchRequest({ active: false }),
      { params: Promise.resolve({ id: "dev-1" }) }
    );

    const { data } = mockDb.displayDevice.update.mock.calls[0][0];
    // Revocación rota el hash → TV Box no puede autenticarse con el cookie del pairing
    expect(data.tokenHash).not.toBe(tokenHashAfterPairing);
    expect(data.active).toBe(false);
  });
});

// ─── H. Playlist rechazado con token antiguo ──────────────────────────────────

describe("H. playlist retorna 401 tras revocación (tokenHash rotado, active=false)", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("playlist con token antiguo no encuentra el dispositivo", async () => {
    // Después de revocación: el dispositivo tiene active=false y tokenHash rotado
    // findFirst({ where: { tokenHash: SHA256(cookieToken), active: true } }) → null
    mockDb.displayDevice.findFirst.mockResolvedValue(null);

    // El TV Box presenta su cookie antigua
    const oldCookieToken = "old-token-from-before-revocation";
    const res = await playlistGET(makePlaylistRequest(oldCookieToken));

    expect(res.status).toBe(401);
    // Verificar que se buscó con active=true (no encontraría nada con active=false)
    expect(mockDb.displayDevice.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ active: true }),
      })
    );
  });

  it("playlist sin cookie retorna 401 inmediatamente", async () => {
    const res = await playlistGET(
      new NextRequest("http://localhost:3000/api/display/playlist")
    );
    expect(res.status).toBe(401);
    expect(mockDb.displayDevice.findFirst).not.toHaveBeenCalled();
  });
});

// ─── J. Secuencia obligatoria de re-pairing ───────────────────────────────────
//
// Flujo INCORRECTO (falla): revocar → PATCH active=true → generar código → intentar pairing
//   Motivo: pair/route.ts filtra WHERE active: false. Con active=true el findFirst
//   no encuentra el dispositivo → 400 / código inválido.
//
// Flujo CORRECTO: revocar → (mantener active=false) → generar código → pairing
//   El dispositivo está active=false, pairingCodeHash recién generado → pair succeeds.
//
// Esta suite documenta y verifica ambos escenarios.

describe("J. re-pairing: secuencia de admin documentada", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  /**
   * Escenario incorrecto:
   *   admin revoca → PATCH active=true → genera código nuevo → TV Box intenta pairing
   *   El pair/route busca: findFirst({ where: { pairingCodeHash, active: false } })
   *   Como el dispositivo ya está active=true → findFirst devuelve null → 400
   */
  it("pairing falla si admin hizo PATCH active=true antes del nuevo pairing", async () => {
    // findFirst → el dispositivo existe pero con active=true (ya reactivado por error)
    // pair/route filtra active: false → no lo encuentra → null
    mockDb.displayDevice.findFirst.mockResolvedValue(null);

    const { POST: pairPOST } = await import("../app/api/display/pair/route");

    const req = new NextRequest("http://localhost:3000/api/display/pair", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "cf-connecting-ip": "192.168.0.50",
      },
      body: JSON.stringify({ code: "12345678", deviceId: "dev-1" }),
    });

    const res = await pairPOST(req);
    // Código correcto pero dispositivo active=true → pair no lo encuentra → 400
    expect(res.status).toBe(400);
  });

  /**
   * Secuencia correcta:
   *   admin revoca (active=false, tokenHash rotado, pairingCodeHash=null)
   *   → admin genera nuevo código (pairingCodeHash=nuevo-hash, active sigue false)
   *   → TV Box llama pair → findFirst halla dispositivo (active=false, hash coincide)
   *   → updateMany CAS atomic: active=true, tokenHash=nuevo, limpia código
   *   → pair devuelve 200
   *
   * Aquí verificamos solo el MOCK correcto: findFirst devuelve dispositivo active=false,
   * updateMany retorna count=1 → pair debe retornar 200.
   */
  it("pairing succeed cuando el dispositivo está active=false con nuevo código", async () => {
    // La ruta llama a hashPairingCode(code) y compara contra el valor en BD.
    // El mock debe devolver el hash REAL del código "12345678" para que coincidan.
    const correctCodeHash = hashPairingCode("12345678");

    // Dispositivo post-revocación, antes del pairing: active=false, nuevo código
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      name: "TV Sala",
      pairingCodeHash: correctCodeHash,
      pairingExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      pairingAttempts: 0,
      pairingLockedUntil: null,
    });

    // CAS exitoso → se vincula el dispositivo
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });

    const { POST: pairPOST } = await import("../app/api/display/pair/route");

    const req = new NextRequest("http://localhost:3000/api/display/pair", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "cf-connecting-ip": "192.168.0.50",
      },
      body: JSON.stringify({ code: "12345678", deviceId: "dev-1" }),
    });

    const res = await pairPOST(req);
    expect(res.status).toBe(200);
  });
});

// ─── I. DELETE dispositivo ─────────────────────────────────────────────────────

describe("I. DELETE dispositivo — elimina permanentemente", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("DELETE elimina el dispositivo", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(deviceWithPendingCode);
    mockDb.displayDevice.delete.mockResolvedValue({});

    const res = await DELETE(
      makeDeleteRequest(),
      { params: Promise.resolve({ id: "dev-1" }) }
    );
    expect(res.status).toBe(200);
    expect(mockDb.displayDevice.delete).toHaveBeenCalledWith({ where: { id: "dev-1" } });
  });

  it("DELETE retorna 404 si no existe", async () => {
    mockDb.displayDevice.findUnique.mockResolvedValue(null);

    const res = await DELETE(
      makeDeleteRequest("dev-inexistente"),
      { params: Promise.resolve({ id: "dev-inexistente" }) }
    );
    expect(res.status).toBe(404);
  });
});
