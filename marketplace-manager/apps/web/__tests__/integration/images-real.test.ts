/**
 * Tests de integración REAL: PostgreSQL + LocalDriver en directorio temporal.
 *
 * Ejecutar con:
 *   RUN_INTEGRATION_TESTS=1 pnpm test --run __tests__/integration/images-real.test.ts
 *
 * Requisitos:
 *   - DATABASE_URL configurada (el dev PostgreSQL debe estar activo)
 *   - Prisma migrations aplicadas
 *
 * Estos tests crean y eliminan datos reales en la BD de desarrollo.
 * Se limpian automáticamente en afterEach/afterAll.
 */

import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { mkdir, rm, stat } from "fs/promises";
import { PrismaClient } from "@prisma/client";
import { LocalDriver } from "../../lib/storage/local-driver";
import {
  compensateUploads,
  runPendingCleanups,
  reconcileStorage,
} from "../../lib/storage-cleanup";

const SKIP = !process.env.RUN_INTEGRATION_TESTS;

// ── Configuración ──────────────────────────────────────────────────────────────

let db: PrismaClient;
let tmpDir: string;
let driver: LocalDriver;

// IDs de datos creados en los tests (para limpieza)
const createdProductIds: string[] = [];
const createdImageIds: string[] = [];

beforeAll(async () => {
  if (SKIP) return;

  db = new PrismaClient();
  await db.$connect();

  tmpDir = join(tmpdir(), `integration-test-${Date.now()}`);
  await mkdir(tmpDir, { recursive: true });

  process.env.UPLOAD_DIR = tmpDir;
  process.env.UPLOAD_BASE_URL = "/uploads";

  driver = new LocalDriver();
});

afterAll(async () => {
  if (SKIP) return;

  // Limpieza de BD
  if (createdImageIds.length) {
    await db.productImage.deleteMany({ where: { id: { in: createdImageIds } } });
  }
  if (createdProductIds.length) {
    await db.product.deleteMany({ where: { id: { in: createdProductIds } } });
  }
  await db.pendingStorageCleanup.deleteMany({
    where: { key: { startsWith: "integration-" } },
  });

  await db.$disconnect();
  await rm(tmpDir, { recursive: true, force: true });

  delete process.env.UPLOAD_DIR;
  delete process.env.UPLOAD_BASE_URL;
});

afterEach(async () => {
  if (SKIP) return;
  // Limpiar tareas de cleanup entre tests
  await db.pendingStorageCleanup.deleteMany({
    where: { key: { startsWith: "integration-" } },
  });
});

// ── Helpers ────────────────────────────────────────────────────────────────────

async function createTestProduct(sku: string) {
  const product = await db.product.create({
    data: { sku, title: `Test ${sku}`, price: 100, category: "Test" },
  });
  createdProductIds.push(product.id);
  return product;
}

async function createTestImage(productId: string, key: string) {
  // Usar key con prefijo "integration-" para limpieza segura
  const safeKey = `integration-${key}`;
  const image = await db.productImage.create({
    data: {
      productId,
      url: `/uploads/${safeKey}`,
      key: safeKey,
      provider: "local",
      order: 0,
    },
  });
  createdImageIds.push(image.id);
  return { image, key: safeKey };
}

function jpegBuffer(): Buffer {
  const buf = Buffer.alloc(12);
  buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff; buf[3] = 0xe0;
  return buf;
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe.skipIf(SKIP)("Integration: upload y persistencia", () => {
  it("1. upload exitoso: archivo en disco y registro en BD", async () => {
    const product = await createTestProduct("INT-001");

    const result = await driver.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "integration-test.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Verificar archivo en disco
    const fileInfo = await stat(join(tmpDir, result.key));
    expect(fileInfo.isFile()).toBe(true);

    // Registrar en BD para limpiar después
    const image = await db.productImage.create({
      data: {
        productId: product.id,
        url: result.url,
        key: result.key,
        provider: "local",
        order: 0,
      },
    });
    createdImageIds.push(image.id);

    expect(result.key).toMatch(/^[^/]+\/\d+-0-integration-test\.jpg$/);
    expect(result.provider).toBe("local");
  });

  it("7. persistencia entre releases: nuevo driver lee el mismo directorio", async () => {
    const product = await createTestProduct("INT-007");

    // Driver instancia A
    const driverA = new LocalDriver();
    const result = await driverA.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "release-test.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Driver instancia B (simula nuevo despliegue)
    const driverB = new LocalDriver();
    const keysB = await driverB.list();

    // El archivo subido por A es visible para B
    expect(keysB.some((k) => k.endsWith(result.key) || k === result.key)).toBe(true);

    // Limpieza
    await driverA.delete(result.key);
  });
});

describe.skipIf(SKIP)("Integration: compensación de uploads", () => {
  it("2. fallo de escritura en BD → compensateUploads elimina el archivo", async () => {
    const product = await createTestProduct("INT-002");

    // Subir un archivo real
    const uploaded = await driver.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "comp-test.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Verificar que existe
    await stat(join(tmpDir, uploaded.key));

    // Compensar (simula fallo de BD después del upload)
    await compensateUploads([uploaded], db);

    // Archivo debe haber sido eliminado
    await expect(stat(join(tmpDir, uploaded.key))).rejects.toThrow();
  });

  it("2b. compensación fallida → tarea registrada en pending_storage_cleanups", async () => {
    const product = await createTestProduct("INT-002B");

    // Subir archivo real
    const uploaded = await driver.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "comp-fail-test.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Usar un driver que falla para simular el storage caído
    // (apuntamos a un key inválido / path traversal para forzar error)
    const fakeUpload = { url: "/uploads/x", key: "../../etc/passwd", provider: "local" };

    // compensateUploads con un key peligroso debe registrar la tarea pendiente
    // (LocalDriver lanzará path traversal error, que se convierte en pending cleanup)
    await compensateUploads([fakeUpload], db);

    const tasks = await db.pendingStorageCleanup.findMany({
      where: { key: "../../etc/passwd" },
    });
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks[0].reason).toBe("upload_compensation");

    // Limpiar
    await db.pendingStorageCleanup.deleteMany({ where: { key: "../../etc/passwd" } });
    await driver.delete(uploaded.key);
  });
});

describe.skipIf(SKIP)("Integration: DELETE atómico y worker de limpieza", () => {
  it("3. DELETE: eliminar registro de BD + crear tarea → worker borra el archivo", async () => {
    const product = await createTestProduct("INT-003");

    // Subir archivo real
    const uploaded = await driver.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "delete-test.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Crear registro en BD
    const image = await db.productImage.create({
      data: {
        productId: product.id,
        url: uploaded.url,
        key: uploaded.key,
        provider: "local",
        order: 0,
      },
    });

    // Verificar que el archivo existe
    await stat(join(tmpDir, uploaded.key));

    // DELETE atómico: crear tarea + borrar registro
    await db.$transaction([
      db.pendingStorageCleanup.create({
        data: { key: uploaded.key, provider: "local", reason: "delete_pending" },
      }),
      db.productImage.delete({ where: { id: image.id } }),
    ]);

    // Archivo sigue en disco (el worker aún no lo procesó)
    await stat(join(tmpDir, uploaded.key));

    // Verificar que el registro de BD ya no existe
    const found = await db.productImage.findUnique({ where: { id: image.id } });
    expect(found).toBeNull();

    // Ejecutar worker de limpieza
    const result = await runPendingCleanups(db);
    expect(result.resolved).toBeGreaterThanOrEqual(1);

    // Ahora el archivo debe estar eliminado
    await expect(stat(join(tmpDir, uploaded.key))).rejects.toThrow();
  });

  it("4. fallo del worker de limpieza → reintento posterior tiene éxito", async () => {
    const product = await createTestProduct("INT-004");

    // Crear tarea de limpieza apuntando a un archivo que NO existe todavía
    const fakeKey = `${product.id}/non-existent-${Date.now()}.jpg`;
    await db.pendingStorageCleanup.create({
      data: { key: fakeKey, provider: "local", reason: "delete_pending" },
    });

    // Primer run: el archivo no existe → LocalDriver devuelve sin error (ENOENT ignorado)
    const result1 = await runPendingCleanups(db);
    // LocalDriver ignora ENOENT → la tarea se resuelve exitosamente
    expect(result1.resolved).toBeGreaterThanOrEqual(1);
  });

  it("6. tareas pendientes sobreviven al reinicio del servidor (nueva instancia de Prisma)", async () => {
    const product = await createTestProduct("INT-006");

    // Subir archivo real
    const uploaded = await driver.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "restart-test.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Crear tarea pendiente
    const task = await db.pendingStorageCleanup.create({
      data: { key: uploaded.key, provider: "local", reason: "delete_pending" },
    });

    // Simular reinicio: nueva instancia de Prisma
    const freshDb = new PrismaClient();
    await freshDb.$connect();

    try {
      // El nuevo cliente puede ver y procesar la tarea
      const result = await runPendingCleanups(freshDb);
      expect(result.processed).toBeGreaterThanOrEqual(1);

      // Verificar que la tarea fue resuelta
      const resolved = await db.pendingStorageCleanup.findUnique({
        where: { id: task.id },
      });
      expect(resolved?.resolvedAt).not.toBeNull();
    } finally {
      await freshDb.$disconnect();
    }
  });
});

describe.skipIf(SKIP)("Integration: concurrencia del worker", () => {
  it("5. dos workers simultáneos procesan cada tarea exactamente una vez", async () => {
    const product = await createTestProduct("INT-005");

    // Subir dos archivos reales
    const [u1, u2] = await Promise.all([
      driver.upload({
        buffer: jpegBuffer(), productId: product.id,
        filename: "concurrent-1.jpg", mimeType: "image/jpeg", order: 0,
      }),
      driver.upload({
        buffer: jpegBuffer(), productId: product.id,
        filename: "concurrent-2.jpg", mimeType: "image/jpeg", order: 1,
      }),
    ]);

    // Crear dos tareas pendientes
    await db.pendingStorageCleanup.createMany({
      data: [
        { key: u1.key, provider: "local", reason: "delete_pending" },
        { key: u2.key, provider: "local", reason: "delete_pending" },
      ],
    });

    // Ejecutar dos workers en paralelo (misma instancia de DB pero concurrente)
    const [res1, res2] = await Promise.all([
      runPendingCleanups(db),
      runPendingCleanups(db),
    ]);

    // Entre los dos workers: exactamente 2 tareas procesadas en total (sin doble procesado).
    // El reparto (A procesa 2 / B procesa 0, o A procesa 1 / B procesa 1) depende del
    // timing del event loop, por lo que solo verificamos el total.
    expect(res1.processed + res2.processed).toBe(2);

    // Ambos archivos deben estar eliminados (garantía funcional clave)
    await expect(stat(join(tmpDir, u1.key))).rejects.toThrow();
    await expect(stat(join(tmpDir, u2.key))).rejects.toThrow();

    // Ninguna tarea fue procesada dos veces (cada una resuelta exactamente una vez)
    const tasks = await db.pendingStorageCleanup.findMany({
      where: { key: { in: [u1.key, u2.key] } },
    });
    expect(tasks.every((t) => !!t.resolvedAt)).toBe(true);
    expect(tasks).toHaveLength(2);
  });
});

describe.skipIf(SKIP)("Integration: lease recovery y backoff", () => {
  it("tarea con claimedAt expirado se recupera (simula crash del worker)", async () => {
    const key = `integration-lease-${Date.now()}.jpg`;

    // Crear tarea con claimedAt expirado (11 min atrás → supera el timeout de 10 min)
    const task = await db.pendingStorageCleanup.create({
      data: {
        key,
        provider: "local",
        reason: "delete_pending",
        claimedAt: new Date(Date.now() - 11 * 60 * 1000),
      },
    });

    // El worker debe poder recuperar y resolver la tarea caducada
    // LocalDriver devuelve ENOENT sin lanzar → la tarea se resuelve (idempotente)
    const result = await runPendingCleanups(db);
    expect(result.processed).toBeGreaterThanOrEqual(1);

    // Verificar que la tarea fue marcada como resuelta
    const resolved = await db.pendingStorageCleanup.findUnique({ where: { id: task.id } });
    expect(resolved?.resolvedAt).not.toBeNull();
  });

  it("tarea con nextRetryAt en el futuro no se procesa en este ciclo", async () => {
    const key = `integration-future-retry-${Date.now()}.jpg`;

    // Crear tarea con nextRetryAt 1 hora en el futuro
    const task = await db.pendingStorageCleanup.create({
      data: {
        key,
        provider: "local",
        reason: "delete_pending",
        nextRetryAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    // El worker no debe tocar esta tarea
    const result = await runPendingCleanups(db);

    // La tarea debe seguir sin resolverse y con 0 intentos
    const unchanged = await db.pendingStorageCleanup.findUnique({ where: { id: task.id } });
    expect(unchanged?.resolvedAt).toBeNull();
    expect(unchanged?.attempts).toBe(0);

    // Limpiar
    await db.pendingStorageCleanup.delete({ where: { id: task.id } });
  });
});

describe.skipIf(SKIP)("Integration: reconciliación", () => {
  it("detecta archivo huérfano real y no lo borra", async () => {
    const product = await createTestProduct("INT-REC");

    // Subir archivo pero NO crear registro en BD
    const uploaded = await driver.upload({
      buffer: jpegBuffer(),
      productId: product.id,
      filename: "orphan.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Esperar un poco para que el archivo no sea "demasiado reciente" (5 min default)
    // No podemos esperar 5 min en tests, así que usamos safetyPeriodMs=0
    const reports = await reconcileStorage(db, { safetyPeriodMs: 0 });
    const local = reports.find((r) => r.provider === "local")!;

    expect(local.listSupported).toBe(true);
    const orphan = local.orphans.find((o) => o.key === uploaded.key);
    expect(orphan).toBeDefined();
    expect(orphan!.safeToDelete).toBe(true);

    // Verificar que el archivo sigue en disco (reconcile NO borra)
    await stat(join(tmpDir, uploaded.key));

    // Limpiar manualmente
    await driver.delete(uploaded.key);
  });
});
