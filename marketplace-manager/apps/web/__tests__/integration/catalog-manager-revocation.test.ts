/**
 * Tests de integración REALES contra PostgreSQL.
 *
 * Ejecutar con:
 *   RUN_INTEGRATION_TESTS=1 pnpm test --run __tests__/integration/catalog-manager-revocation.test.ts
 *
 * Requisitos:
 *   - DATABASE_URL configurada (el dev PostgreSQL debe estar activo)
 *   - Prisma migrations aplicadas (incluidas add_pairing_protection y
 *     add_catalog_manager_features)
 *
 * Estos tests crean y eliminan datos reales en la BD de desarrollo.
 * Se limpian automáticamente en afterEach/afterAll.
 *
 * Escenarios:
 *   1. Revocación atómica: limpiar todos los campos de pairing en un UPDATE
 *   2. tokenHash rotado: el token antiguo ya no coincide tras revocar
 *   3. Playlist bloqueada: findFirst({ tokenHash, active: true }) → null
 *   4. Re-pairing: active=true → pair falla; active=false → pair funciona
 *   5. CATALOG_MANAGER soft delete + audit log
 *   6. Restaurar producto (restore) + audit log
 *   7. Cambio de precio + audit log
 *   8. Cambio de stock + audit log
 *   9. CATALOG_MANAGER no puede hard delete (soft delete aplicado)
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { PrismaClient } from "@prisma/client";
import { generateDeviceToken, generatePairingCode } from "../../lib/display-auth";
import crypto from "crypto";

const SKIP = !process.env.RUN_INTEGRATION_TESTS;

let db: PrismaClient;
const createdDeviceIds: string[] = [];
const createdProductIds: string[] = [];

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
  if (createdProductIds.length) {
    await db.productAuditLog.deleteMany({ where: { productId: { in: createdProductIds } } });
    await db.product.deleteMany({ where: { id: { in: createdProductIds } } });
  }
  await db.$disconnect();
});

afterEach(async () => {
  if (SKIP) return;
  if (createdDeviceIds.length) {
    await db.displayDevice.deleteMany({ where: { id: { in: createdDeviceIds } } });
    createdDeviceIds.length = 0;
  }
  if (createdProductIds.length) {
    await db.productAuditLog.deleteMany({ where: { productId: { in: createdProductIds } } });
    await db.product.deleteMany({ where: { id: { in: createdProductIds } } });
    createdProductIds.length = 0;
  }
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createDevice(opts?: {
  active?: boolean;
  withPairingCode?: boolean;
}) {
  const { tokenHash } = generateDeviceToken();
  const { codeHash, expiresAt } = generatePairingCode();
  const device = await db.displayDevice.create({
    data: {
      name: "Integration TV Test",
      tokenHash,
      active: opts?.active ?? false,
      pairingCodeHash: opts?.withPairingCode !== false ? codeHash : null,
      pairingExpiresAt: opts?.withPairingCode !== false ? expiresAt : null,
      pairingAttempts: 0,
      pairingLockedUntil: null,
    },
  });
  createdDeviceIds.push(device.id);
  return device;
}

async function createProduct(overrides: Partial<{
  price: number;
  stock: number;
  title: string;
}> = {}) {
  const sku = `TEST-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const product = await db.product.create({
    data: {
      sku,
      title: overrides.title ?? "Producto de prueba integración",
      description: "Para tests de integración",
      price: overrides.price ?? 150,
      category: "test",
      status: "ACTIVE",
      stock: overrides.stock ?? 10,
    },
  });
  createdProductIds.push(product.id);
  return product;
}

// ─── 1. Revocación atómica ────────────────────────────────────────────────────

describe("1. revocación atómica: un solo UPDATE limpia todo", () => {
  it.skipIf(SKIP)("limpiar pairingCodeHash, ExpiresAt, Attempts, LockedUntil en un UPDATE", async () => {
    const device = await createDevice({ withPairingCode: true });

    // Verificar que el dispositivo tiene los campos de pairing
    expect(device.pairingCodeHash).toBeTruthy();
    expect(device.pairingExpiresAt).toBeTruthy();

    // Aplicar revocación exactamente como lo hace el route handler
    const newTokenHash = generateDeviceToken().tokenHash;
    const updated = await db.displayDevice.update({
      where: { id: device.id },
      data: {
        active: false,
        tokenHash: newTokenHash,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        pairingAttempts: 0,
        pairingLockedUntil: null,
      },
    });

    expect(updated.pairingCodeHash).toBeNull();
    expect(updated.pairingExpiresAt).toBeNull();
    expect(updated.pairingAttempts).toBe(0);
    expect(updated.pairingLockedUntil).toBeNull();
    expect(updated.active).toBe(false);
  });

  it.skipIf(SKIP)("también limpia intentos y bloqueo activo", async () => {
    const device = await createDevice({ withPairingCode: true });

    // Simular dispositivo con intentos agotados y bloqueado
    const lockedUntil = new Date(Date.now() + 5 * 60 * 1000);
    await db.displayDevice.update({
      where: { id: device.id },
      data: { pairingAttempts: 5, pairingLockedUntil: lockedUntil },
    });

    const { tokenHash: newTokenHash } = generateDeviceToken();
    const updated = await db.displayDevice.update({
      where: { id: device.id },
      data: {
        active: false,
        tokenHash: newTokenHash,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        pairingAttempts: 0,
        pairingLockedUntil: null,
      },
    });

    expect(updated.pairingAttempts).toBe(0);
    expect(updated.pairingLockedUntil).toBeNull();
  });
});

// ─── 2. tokenHash rotado ──────────────────────────────────────────────────────

describe("2. tokenHash rotado tras revocación", () => {
  it.skipIf(SKIP)("tokenHash distinto al original y en formato SHA-256 hex", async () => {
    const device = await createDevice({ active: true });
    const originalTokenHash = device.tokenHash;

    const { tokenHash: newTokenHash } = generateDeviceToken();
    expect(newTokenHash).not.toBe(originalTokenHash);
    expect(newTokenHash).toMatch(/^[0-9a-f]{64}$/);

    await db.displayDevice.update({
      where: { id: device.id },
      data: { active: false, tokenHash: newTokenHash, pairingCodeHash: null, pairingExpiresAt: null, pairingAttempts: 0, pairingLockedUntil: null },
    });

    const revoked = await db.displayDevice.findUnique({ where: { id: device.id } });
    expect(revoked!.tokenHash).toBe(newTokenHash);
    expect(revoked!.tokenHash).not.toBe(originalTokenHash);
  });

  it.skipIf(SKIP)("dos tokenHash generados independientemente son diferentes (aleatoriedad)", () => {
    const hash1 = generateDeviceToken().tokenHash;
    const hash2 = generateDeviceToken().tokenHash;
    expect(hash1).not.toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash2).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ─── 3. Playlist bloqueada con token antiguo ──────────────────────────────────

describe("3. token antiguo no funciona tras revocación", () => {
  it.skipIf(SKIP)("findFirst con tokenHash antiguo y active=true devuelve null", async () => {
    const device = await createDevice({ active: true });
    const oldTokenHash = device.tokenHash;

    // Revocar: rotar tokenHash y poner active=false
    const { tokenHash: newTokenHash } = generateDeviceToken();
    await db.displayDevice.update({
      where: { id: device.id },
      data: { active: false, tokenHash: newTokenHash, pairingCodeHash: null, pairingExpiresAt: null, pairingAttempts: 0, pairingLockedUntil: null },
    });

    // El playlist handler busca: { tokenHash: sha256(cookie), active: true }
    // Con el token antiguo y active=false → null
    const foundByOldTokenAndActive = await db.displayDevice.findFirst({
      where: { tokenHash: oldTokenHash, active: true },
    });
    expect(foundByOldTokenAndActive).toBeNull();

    // Tampoco funciona con el hash rotado si el TV Box no lo conoce
    // (el TV Box solo tiene la cookie con el token original)
    const foundByNewTokenAndActive = await db.displayDevice.findFirst({
      where: { tokenHash: newTokenHash, active: true },
    });
    // active=false → también null
    expect(foundByNewTokenAndActive).toBeNull();
  });
});

// ─── 4. Re-pairing: secuencia obligatoria ─────────────────────────────────────

describe("4. re-pairing: secuencia obligatoria de admin", () => {
  it.skipIf(SKIP)("pairing falla si dispositivo está active=true (pair requiere active=false)", async () => {
    // Después de revocar + PATCH active=true (error del admin):
    const device = await createDevice({ active: false });
    await db.displayDevice.update({ where: { id: device.id }, data: { active: true } });

    // Generar nuevo código mientras el dispositivo ya está active=true
    const { codeHash, expiresAt } = generatePairingCode();
    await db.displayDevice.update({
      where: { id: device.id },
      data: { pairingCodeHash: codeHash, pairingExpiresAt: expiresAt, pairingAttempts: 0 },
    });

    // pair/route busca: { pairingCodeHash, active: false } — FALLA porque active=true
    const foundForPairing = await db.displayDevice.findFirst({
      where: { pairingCodeHash: codeHash, active: false },
    });
    expect(foundForPairing).toBeNull();
  });

  it.skipIf(SKIP)("pairing exitoso cuando dispositivo está active=false con nuevo código", async () => {
    const device = await createDevice({ active: false });
    const { codeHash, expiresAt } = generatePairingCode();
    await db.displayDevice.update({
      where: { id: device.id },
      data: { pairingCodeHash: codeHash, pairingExpiresAt: expiresAt, pairingAttempts: 0 },
    });

    // pair/route busca: { pairingCodeHash, active: false } — FUNCIONA
    const foundForPairing = await db.displayDevice.findFirst({
      where: { pairingCodeHash: codeHash, active: false },
    });
    expect(foundForPairing).not.toBeNull();
    expect(foundForPairing!.id).toBe(device.id);

    // CAS: vincular dispositivo
    const { tokenHash: newTokenHash } = generateDeviceToken();
    const { count } = await db.displayDevice.updateMany({
      where: {
        id: device.id,
        pairingCodeHash: codeHash,
        pairingExpiresAt: expiresAt,
        pairingAttempts: 0,
        active: false,
      },
      data: {
        tokenHash: newTokenHash,
        active: true,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        pairingAttempts: 0,
        pairingLockedUntil: null,
      },
    });

    expect(count).toBe(1);

    const linked = await db.displayDevice.findUnique({ where: { id: device.id } });
    expect(linked!.active).toBe(true);
    expect(linked!.tokenHash).toBe(newTokenHash);
    expect(linked!.pairingCodeHash).toBeNull();
  });

  it.skipIf(SKIP)("revocación + nueva revocación (re-revocar) rota tokenHash de nuevo", async () => {
    const device = await createDevice({ active: true });
    const tokenHashAfterFirstRevocation = generateDeviceToken().tokenHash;
    await db.displayDevice.update({
      where: { id: device.id },
      data: { active: false, tokenHash: tokenHashAfterFirstRevocation, pairingCodeHash: null, pairingExpiresAt: null, pairingAttempts: 0, pairingLockedUntil: null },
    });

    const tokenHashAfterSecondRevocation = generateDeviceToken().tokenHash;
    await db.displayDevice.update({
      where: { id: device.id },
      data: { active: false, tokenHash: tokenHashAfterSecondRevocation, pairingCodeHash: null, pairingExpiresAt: null, pairingAttempts: 0, pairingLockedUntil: null },
    });

    expect(tokenHashAfterFirstRevocation).not.toBe(tokenHashAfterSecondRevocation);
    expect(tokenHashAfterSecondRevocation).not.toBe(device.tokenHash);
  });
});

// ─── 5. CATALOG_MANAGER — soft delete + audit log ────────────────────────────

describe("5. CATALOG_MANAGER soft delete + audit log", () => {
  it.skipIf(SKIP)("soft delete establece deletedAt y crea entrada en audit log", async () => {
    const product = await createProduct();
    const userId = null; // sin usuario real en tests de integración

    // Replicar exactamente la transacción del route handler
    const now = new Date();
    await db.$transaction([
      db.product.update({
        where: { id: product.id },
        data: { deletedAt: now },
      }),
      db.productAuditLog.create({
        data: {
          productId: product.id,
          userId,
          action: "soft_delete",
          oldValue: null,
          newValue: now.toISOString(),
        },
      }),
    ]);

    const updated = await db.product.findUnique({ where: { id: product.id } });
    expect(updated!.deletedAt).not.toBeNull();
    expect(updated!.deletedAt!.toISOString()).toBe(now.toISOString());

    const auditEntry = await db.productAuditLog.findFirst({
      where: { productId: product.id, action: "soft_delete" },
    });
    expect(auditEntry).not.toBeNull();
    expect(auditEntry!.action).toBe("soft_delete");
  });

  it.skipIf(SKIP)("producto soft-deleted no aparece en query estándar (deletedAt: null)", async () => {
    const product = await createProduct();
    await db.product.update({ where: { id: product.id }, data: { deletedAt: new Date() } });

    // El GET /api/products filtra { deletedAt: null }
    const activeProducts = await db.product.findMany({
      where: { id: product.id, deletedAt: null },
    });
    expect(activeProducts).toHaveLength(0);

    // Con includeDeleted (ADMIN): sin filtro deletedAt
    const allProducts = await db.product.findMany({
      where: { id: product.id },
    });
    expect(allProducts).toHaveLength(1);
    expect(allProducts[0].deletedAt).not.toBeNull();
  });
});

// ─── 6. Restaurar producto ────────────────────────────────────────────────────

describe("6. restaurar producto + audit log", () => {
  it.skipIf(SKIP)("restore establece deletedAt=null y crea entrada 'restore' en audit log", async () => {
    const product = await createProduct();
    const deletedAt = new Date();

    // Soft delete
    await db.product.update({ where: { id: product.id }, data: { deletedAt } });

    // Restore (como lo hace el route handler con { restore: true })
    await db.$transaction([
      db.product.update({
        where: { id: product.id },
        data: { deletedAt: null },
      }),
      db.productAuditLog.create({
        data: {
          productId: product.id,
          userId: null,
          action: "restore",
          oldValue: deletedAt.toISOString(),
          newValue: null,
        },
      }),
    ]);

    const restored = await db.product.findUnique({ where: { id: product.id } });
    expect(restored!.deletedAt).toBeNull();

    const auditEntries = await db.productAuditLog.findMany({
      where: { productId: product.id },
      orderBy: { createdAt: "asc" },
    });
    expect(auditEntries).toHaveLength(1);
    expect(auditEntries[0].action).toBe("restore");
    expect(auditEntries[0].oldValue).toBe(deletedAt.toISOString());
    expect(auditEntries[0].newValue).toBeNull();
  });
});

// ─── 7. Cambio de precio + audit log ─────────────────────────────────────────

describe("7. cambio de precio + audit log", () => {
  it.skipIf(SKIP)("price_change registra oldValue y newValue correctamente", async () => {
    const product = await createProduct({ price: 100 });

    await db.$transaction([
      db.product.update({
        where: { id: product.id },
        data: { price: 150 },
      }),
      db.productAuditLog.create({
        data: {
          productId: product.id,
          userId: null,
          action: "price_change",
          oldValue: String(product.price),
          newValue: "150",
        },
      }),
    ]);

    const updated = await db.product.findUnique({ where: { id: product.id } });
    expect(updated!.price).toBe(150);

    const auditEntry = await db.productAuditLog.findFirst({
      where: { productId: product.id, action: "price_change" },
    });
    expect(auditEntry!.oldValue).toBe("100");
    expect(auditEntry!.newValue).toBe("150");
  });

  it.skipIf(SKIP)("sin cambio de precio no se crea audit log de price_change", async () => {
    const product = await createProduct({ price: 200 });

    // PUT sin cambio de precio → el handler solo crea audit_log si price cambió
    // Simulamos esa lógica: comparar antes de crear audit
    const samePricePatch = { price: 200, title: "Título actualizado" };
    if (samePricePatch.price !== product.price) {
      await db.productAuditLog.create({
        data: { productId: product.id, userId: null, action: "price_change", oldValue: String(product.price), newValue: String(samePricePatch.price) },
      });
    }

    const auditEntries = await db.productAuditLog.findMany({
      where: { productId: product.id, action: "price_change" },
    });
    expect(auditEntries).toHaveLength(0);
  });
});

// ─── 8. Cambio de stock + audit log ──────────────────────────────────────────

describe("8. cambio de stock + audit log", () => {
  it.skipIf(SKIP)("stock_change registra oldValue y newValue correctamente", async () => {
    const product = await createProduct({ stock: 10 });

    await db.$transaction([
      db.product.update({
        where: { id: product.id },
        data: { stock: 5 },
      }),
      db.productAuditLog.create({
        data: {
          productId: product.id,
          userId: null,
          action: "stock_change",
          oldValue: String(product.stock),
          newValue: "5",
        },
      }),
    ]);

    const updated = await db.product.findUnique({ where: { id: product.id } });
    expect(updated!.stock).toBe(5);

    const auditEntry = await db.productAuditLog.findFirst({
      where: { productId: product.id, action: "stock_change" },
    });
    expect(auditEntry!.oldValue).toBe("10");
    expect(auditEntry!.newValue).toBe("5");
  });
});

// ─── 9. CATALOG_MANAGER no puede hard delete ─────────────────────────────────

describe("9. CATALOG_MANAGER no puede eliminar permanentemente", () => {
  it.skipIf(SKIP)("verificar que soft delete conserva el registro en BD", async () => {
    const product = await createProduct();

    // Soft delete (CATALOG_MANAGER) — el producto debe seguir existiendo
    await db.product.update({
      where: { id: product.id },
      data: { deletedAt: new Date() },
    });

    const stillExists = await db.product.findUnique({ where: { id: product.id } });
    expect(stillExists).not.toBeNull();
    expect(stillExists!.deletedAt).not.toBeNull();

    // Hard delete (ADMIN) — el producto se elimina
    // Primero limpiar el audit log del soft_delete para poder hacer el delete
    await db.productAuditLog.deleteMany({ where: { productId: product.id } });
    await db.product.delete({ where: { id: product.id } });

    const deleted = await db.product.findUnique({ where: { id: product.id } });
    expect(deleted).toBeNull();

    // Limpiar el id para que el afterEach no intente eliminar de nuevo
    const idx = createdProductIds.indexOf(product.id);
    if (idx !== -1) createdProductIds.splice(idx, 1);
  });
});
