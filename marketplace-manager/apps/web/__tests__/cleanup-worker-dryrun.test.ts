/**
 * Tests para scripts/cleanup-worker.mjs — modo DRY_RUN.
 *
 * Objetivo: demostrar que cuando CLEANUP_DRY_RUN=1 el worker no ejecuta
 * ninguna operación de escritura en PostgreSQL ni elimina archivos.
 *
 * Operaciones prohibidas en DRY_RUN:
 *   - pendingStorageCleanup.updateMany  (reclamar tarea)
 *   - pendingStorageCleanup.update      (resolver / fallar tarea)
 *   - node:fs/promises unlink           (eliminar archivo local)
 *
 * Operaciones permitidas en DRY_RUN (solo lectura):
 *   - pendingStorageCleanup.findMany    (listar tareas)
 *   - pendingStorageCleanup.count       (tareas agotadas al final del loop)
 *
 * Notas de implementación:
 *   - vi.mock() se hoist (eleva) antes de los imports, por lo que las
 *     variables de mock deben declararse con vi.hoisted() para ser accesibles
 *     tanto en las factories como en los tests.
 *   - `runCleanup` acepta `{ dryRun }` como segundo argumento, lo que permite
 *     controlar el modo en tests sin depender de process.env (que se evaluaría
 *     antes del import en ESM y no podría cambiarse por test).
 *   - La guardia fileURLToPath(...) === process.argv[1] evita que el punto
 *     de entrada se ejecute al importar el módulo en Vitest.
 *   - El modo real (dryRun=false) está cubierto por storage-cleanup.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks (vi.hoisted: disponibles antes y dentro de las factories) ───────────

const { mockFindMany, mockUpdateMany, mockUpdate, mockCount, mockUnlink } = vi.hoisted(() => ({
  mockFindMany: vi.fn(),
  mockUpdateMany: vi.fn(),
  mockUpdate: vi.fn(),
  mockCount: vi.fn().mockResolvedValue(0),
  mockUnlink: vi.fn(),
}));

vi.mock("@prisma/client", () => ({
  PrismaClient: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  unlink: mockUnlink,
}));

// ── Import del worker (DRY_RUN ya es true) ────────────────────────────────────

import { runCleanup } from "../scripts/cleanup-worker.mjs";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeTask(overrides: Partial<{
  id: string; key: string; provider: string; attempts: number;
  claimedAt: Date | null; nextRetryAt: Date | null; resolvedAt: Date | null;
}> = {}) {
  return {
    id: "task-1",
    key: "products/foto.jpg",
    provider: "local",
    reason: "delete_pending",
    attempts: 0,
    claimedAt: null,
    nextRetryAt: null,
    resolvedAt: null,
    lastError: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function makeDb() {
  return {
    pendingStorageCleanup: {
      findMany: mockFindMany,
      updateMany: mockUpdateMany,
      update: mockUpdate,
      count: mockCount,
    },
  } as unknown as import("@prisma/client").PrismaClient;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("cleanup-worker.mjs — DRY_RUN=1 no escribe en BD ni elimina archivos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCount.mockResolvedValue(0);
  });

  it("con tareas pendientes: findMany se llama pero updateMany y update NO se llaman", async () => {
    mockFindMany.mockResolvedValue([makeTask(), makeTask({ id: "task-2", key: "products/b.jpg" })]);

    const db = makeDb();
    const result = await runCleanup(db, { dryRun: true });

    // Solo lectura: findMany permitido
    expect(db.pendingStorageCleanup.findMany).toHaveBeenCalledOnce();
    // Escrituras prohibidas
    expect(db.pendingStorageCleanup.updateMany).not.toHaveBeenCalled();
    expect(db.pendingStorageCleanup.update).not.toHaveBeenCalled();
    expect(mockUnlink).not.toHaveBeenCalled();
    // processed refleja tareas encontradas; resolved y failed = 0
    expect(result.processed).toBe(2);
    expect(result.resolved).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.skippedConcurrent).toBe(0);
  });

  it("con tabla vacía: ninguna operación de escritura ni de eliminación", async () => {
    mockFindMany.mockResolvedValue([]);

    const db = makeDb();
    const result = await runCleanup(db, { dryRun: true });

    expect(db.pendingStorageCleanup.updateMany).not.toHaveBeenCalled();
    expect(db.pendingStorageCleanup.update).not.toHaveBeenCalled();
    expect(mockUnlink).not.toHaveBeenCalled();
    expect(result).toEqual({ processed: 0, resolved: 0, failed: 0, skippedConcurrent: 0 });
  });

  it("con múltiples tareas: updateMany nunca recibe ninguna llamada", async () => {
    mockFindMany.mockResolvedValue([
      makeTask({ id: "t1" }),
      makeTask({ id: "t2", key: "products/c.jpg" }),
      makeTask({ id: "t3", key: "products/d.jpg" }),
    ]);

    const db = makeDb();
    await runCleanup(db, { dryRun: true });

    // Invariante principal: sin reclamos de tareas en DRY_RUN
    expect(db.pendingStorageCleanup.updateMany).toHaveBeenCalledTimes(0);
  });
});
