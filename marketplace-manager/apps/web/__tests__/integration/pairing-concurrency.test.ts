/**
 * Test de integración REAL: concurrencia de pairing contra PostgreSQL.
 *
 * Ejecutar con:
 *   RUN_INTEGRATION_TESTS=1 pnpm test --run __tests__/integration/pairing-concurrency.test.ts
 *
 * Requisitos:
 *   - DATABASE_URL configurada (el dev PostgreSQL debe estar activo)
 *   - Prisma migrations aplicadas (incluida add_pairing_protection)
 *
 * Estos tests crean y eliminan datos reales en la BD de desarrollo.
 * Se limpian automáticamente en afterEach/afterAll.
 *
 * Qué verifica:
 *   1. 10 peticiones incorrectas simultáneas: el contador nunca pierde incrementos.
 *   2. El contador nunca supera 5.
 *   3. Al llegar a 5 se establece pairingLockedUntil = pairingExpiresAt.
 *   4. Un código antiguo regenerado mientras hay peticiones en vuelo no contamina el nuevo.
 *   5. Solo una de múltiples peticiones correctas simultáneas vincula el dispositivo.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { PrismaClient } from "@prisma/client";
import { generatePairingCode, generateDeviceToken } from "../../lib/display-auth";

const SKIP = !process.env.RUN_INTEGRATION_TESTS;

let db: PrismaClient;
const createdDeviceIds: string[] = [];

beforeAll(async () => {
  if (SKIP) return;
  db = new PrismaClient();
  await db.$connect();
});

afterAll(async () => {
  if (SKIP) return;
  if (createdDeviceIds.length) {
    await db.displayDevice.deleteMany({ where: { id: { in: createdDeviceIds } } });
  }
  await db.$disconnect();
});

afterEach(async () => {
  if (SKIP) return;
  // Resetear todos los dispositivos creados en el test
  if (createdDeviceIds.length) {
    await db.displayDevice.deleteMany({ where: { id: { in: createdDeviceIds } } });
    createdDeviceIds.length = 0;
  }
});

/** Crea un DisplayDevice de prueba con un código activo. */
async function createDevice(opts: {
  pairingAttempts?: number;
  codeHash: string;
  expiresAt: Date;
  active?: boolean;
  tokenHash?: string;
}) {
  const { tokenHash } = generateDeviceToken();
  const device = await db.displayDevice.create({
    data: {
      name: "Integration Test TV",
      tokenHash: opts.tokenHash ?? tokenHash,
      pairingCodeHash: opts.codeHash,
      pairingExpiresAt: opts.expiresAt,
      pairingAttempts: opts.pairingAttempts ?? 0,
      pairingLockedUntil: null,
      active: opts.active ?? false,
    },
  });
  createdDeviceIds.push(device.id);
  return device;
}

/**
 * Simula el CAS de incremento tal como lo hace pair/route.ts.
 * Devuelve true si el incremento fue aplicado.
 */
async function casIncrement(
  deviceId: string,
  codeHash: string,
  expiresAt: Date,
  currentAttempts: number,
  maxAttempts: number
): Promise<boolean> {
  const newAttempts = currentAttempts + 1;
  const hitLimit = newAttempts >= maxAttempts;

  const { count } = await db.displayDevice.updateMany({
    where: {
      id: deviceId,
      pairingCodeHash: codeHash,
      pairingExpiresAt: expiresAt,
      pairingAttempts: currentAttempts,
    },
    data: {
      pairingAttempts: { increment: 1 },
      ...(hitLimit ? { pairingLockedUntil: expiresAt } : {}),
    },
  });
  return count === 1;
}

/**
 * Replica el retry loop de pair/route.ts con MAX_CAS_RETRIES=5 y MAX_PAIRING_ATTEMPTS=5.
 * Devuelve el número de intentos de updateMany realizados.
 */
async function failedAttemptWithRetry(
  deviceId: string,
  codeHash: string,
  expiresAt: Date,
  initialAttempts: number
): Promise<number> {
  const MAX_PAIRING_ATTEMPTS = 5;
  const MAX_CAS_RETRIES = 5;
  let currentAttempts = initialAttempts;
  let writeCount = 0;

  for (let retry = 0; retry <= MAX_CAS_RETRIES; retry++) {
    writeCount++;
    const applied = await casIncrement(deviceId, codeHash, expiresAt, currentAttempts, MAX_PAIRING_ATTEMPTS);
    if (applied) break;
    if (retry === MAX_CAS_RETRIES) break;

    const refreshed = await db.displayDevice.findFirst({
      where: { id: deviceId },
      select: { pairingCodeHash: true, pairingExpiresAt: true, pairingAttempts: true, pairingLockedUntil: true },
    });
    if (!refreshed) break;
    if (
      refreshed.pairingCodeHash !== codeHash ||
      refreshed.pairingExpiresAt?.getTime() !== expiresAt.getTime()
    ) break;
    if (
      refreshed.pairingAttempts >= MAX_PAIRING_ATTEMPTS ||
      (refreshed.pairingLockedUntil && refreshed.pairingLockedUntil > new Date())
    ) break;

    currentAttempts = refreshed.pairingAttempts;
  }

  return writeCount;
}

describe.skipIf(SKIP)("pairing — concurrencia real PostgreSQL", () => {
  it("10 peticiones incorrectas simultáneas: el contador final es exactamente 5 y está bloqueado", async () => {
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const device = await createDevice({ codeHash, expiresAt });

    // 10 peticiones concurrentes, todas leen pairingAttempts=0
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        failedAttemptWithRetry(device.id, codeHash, expiresAt, 0)
      )
    );

    const final = await db.displayDevice.findFirst({
      where: { id: device.id },
      select: { pairingAttempts: true, pairingLockedUntil: true },
    });

    // Exactamente 5 intentos aplicados: el contador no pierde ninguno
    expect(final?.pairingAttempts).toBe(5);
    // Al llegar a 5, debe estar bloqueado hasta la expiración
    expect(final?.pairingLockedUntil).toEqual(expiresAt);
    // Total de writeMany: entre 10 (si todas ganaron al primer intento) y 60 (máx retries)
    const totalWrites = results.reduce((a, b) => a + b, 0);
    expect(totalWrites).toBeGreaterThanOrEqual(10);

    console.log(`[concurrencia] writes totales: ${totalWrites}, pairingAttempts final: ${final?.pairingAttempts}`);
  }, 15000);

  it("el contador nunca supera 5 con 20 peticiones concurrentes", async () => {
    const { codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const device = await createDevice({ codeHash, expiresAt });

    await Promise.all(
      Array.from({ length: 20 }, () =>
        failedAttemptWithRetry(device.id, codeHash, expiresAt, 0)
      )
    );

    const final = await db.displayDevice.findFirst({
      where: { id: device.id },
      select: { pairingAttempts: true },
    });

    // Nunca supera MAX_PAIRING_ATTEMPTS = 5
    expect(final?.pairingAttempts).toBeLessThanOrEqual(5);
    expect(final?.pairingAttempts).toBe(5); // debe alcanzar exactamente 5
  }, 15000);

  it("intento con código antiguo no modifica el código nuevo tras regeneración", async () => {
    const { codeHash: oldHash } = generatePairingCode();
    const { codeHash: newHash } = generatePairingCode();
    const oldExpiresAt = new Date(Date.now() + 9 * 60 * 1000);
    const newExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const device = await createDevice({ codeHash: oldHash, expiresAt: oldExpiresAt });

    // Simulamos que el admin regeneró el código (actualizar a newHash/newExpiresAt)
    await db.displayDevice.update({
      where: { id: device.id },
      data: {
        pairingCodeHash: newHash,
        pairingExpiresAt: newExpiresAt,
        pairingAttempts: 0,
        pairingLockedUntil: null,
      },
    });

    // La petición antigua intenta incrementar con oldHash — el WHERE no coincide → count=0
    const applied = await casIncrement(device.id, oldHash, oldExpiresAt, 0, 5);

    const final = await db.displayDevice.findFirst({
      where: { id: device.id },
      select: { pairingAttempts: true, pairingCodeHash: true },
    });

    // El incremento no se aplicó: el nuevo código no fue contaminado
    expect(applied).toBe(false);
    expect(final?.pairingAttempts).toBe(0);
    expect(final?.pairingCodeHash).toBe(newHash);
  }, 10000);

  it("solo una de 10 peticiones correctas simultáneas vincula el dispositivo", async () => {
    const { code, codeHash } = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const device = await createDevice({ codeHash, expiresAt });
    const now = new Date();

    // 10 peticiones correctas simultáneas intentan consumir el código
    const results = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const { tokenHash } = generateDeviceToken();
        const { count } = await db.displayDevice.updateMany({
          where: {
            id: device.id,
            active: false,
            pairingCodeHash: codeHash,
            AND: [
              { pairingExpiresAt: expiresAt },
              { pairingExpiresAt: { gt: now } },
            ],
            pairingAttempts: { lt: 5 },
            OR: [{ pairingLockedUntil: null }, { pairingLockedUntil: { lte: now } }],
          },
          data: {
            tokenHash,
            pairingCodeHash: null,
            pairingExpiresAt: null,
            pairingAttempts: 0,
            pairingLockedUntil: null,
            active: true,
          },
        });
        return count;
      })
    );

    // Exactamente una petición concurrente debe haber aplicado el cambio
    const successes = results.filter(c => c === 1).length;
    expect(successes).toBe(1);

    const final = await db.displayDevice.findFirst({
      where: { id: device.id },
      select: { active: true, pairingCodeHash: true },
    });
    expect(final?.active).toBe(true);
    expect(final?.pairingCodeHash).toBeNull();
  }, 10000);
});
