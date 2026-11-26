/**
 * Tests para lib/storage-cleanup.ts
 *
 * Cubre:
 *   compensateUploads: borrado exitoso, fallo de storage, doble fallo
 *   runPendingCleanups: backoff, bloqueo concurrente, idempotencia, agotadas
 *   reconcileStorage: sin huérfanos, con huérfanos, período de seguridad, sin list()
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  compensateUploads,
  runPendingCleanups,
  reconcileStorage,
} from "../lib/storage-cleanup";
import type { UploadedFile } from "../lib/storage";

// ── Mock de getDriverForProvider y getStorageDriver ───────────────────────────
const mockDelete = vi.fn();
const mockList = vi.fn<() => Promise<string[]>>();
const mockMtime = vi.fn<(k: string) => Promise<Date | null>>().mockResolvedValue(null);

vi.mock("../lib/storage", () => ({
  getDriverForProvider: (provider: string) => ({
    delete: mockDelete,
    ...(provider === "local"
      ? { list: mockList, mtime: mockMtime }
      : {}),
  }),
  getStorageDriver: () => ({ upload: vi.fn(), delete: mockDelete, list: mockList }),
}));

// ── Mock de PrismaClient ───────────────────────────────────────────────────────

function makeDb(overrides: Record<string, unknown> = {}) {
  return {
    productImage: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    pendingStorageCleanup: {
      create: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    ...overrides,
  } as unknown as import("@prisma/client").PrismaClient;
}

function upload(key: string, provider = "local"): UploadedFile {
  return { url: `/uploads/${key}`, key, provider };
}

function pendingTask(overrides: Partial<{
  id: string; key: string; provider: string; reason: string;
  attempts: number; maxAttempts: number; claimedAt: Date | null; nextRetryAt: Date | null;
}> = {}) {
  return {
    id: "cleanup-1",
    key: "prod/foto.jpg",
    provider: "local",
    reason: "delete_pending",
    attempts: 0,
    maxAttempts: 5,
    claimedAt: null,
    nextRetryAt: null,
    lastError: null,
    createdAt: new Date(),
    resolvedAt: null,
    ...overrides,
  };
}

// ── compensateUploads ──────────────────────────────────────────────────────────

describe("compensateUploads", () => {
  beforeEach(() => vi.clearAllMocks());

  it("elimina todos los archivos cuando storage funciona", async () => {
    mockDelete.mockResolvedValue(undefined);
    const db = makeDb();
    const result = await compensateUploads([upload("a.jpg"), upload("b.png")], db);

    expect(result).toEqual({ deleted: 2, pendingCreated: 0, doubleFailures: 0 });
    expect(mockDelete).toHaveBeenCalledTimes(2);
    expect(db.pendingStorageCleanup.create).not.toHaveBeenCalled();
  });

  it("si storage falla, registra tarea con reason=upload_compensation", async () => {
    mockDelete.mockRejectedValue(new Error("Disk full"));
    const db = makeDb();
    const result = await compensateUploads([upload("foto.jpg")], db);

    expect(result.pendingCreated).toBe(1);
    expect(db.pendingStorageCleanup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        key: "foto.jpg",
        reason: "upload_compensation",
        lastError: "Disk full",
      }),
    });
  });

  it("si storage Y BD fallan (doble fallo), no lanza", async () => {
    mockDelete.mockRejectedValue(new Error("Storage dead"));
    const db = makeDb();
    (db.pendingStorageCleanup.create as ReturnType<typeof vi.fn>)
      .mockRejectedValue(new Error("DB dead"));

    const result = await compensateUploads([upload("foto.jpg")], db);
    expect(result.doubleFailures).toBe(1);
    // No debe lanzar — el llamante maneja el 500
  });

  it("lista vacía no hace nada", async () => {
    const db = makeDb();
    const result = await compensateUploads([], db);
    expect(result).toEqual({ deleted: 0, pendingCreated: 0, doubleFailures: 0 });
  });
});

// ── runPendingCleanups ─────────────────────────────────────────────────────────

describe("runPendingCleanups", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reintento exitoso: marca resolvedAt, limpia claimedAt", async () => {
    mockDelete.mockResolvedValue(undefined);
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask(),
    ]);

    const result = await runPendingCleanups(db);

    expect(result).toEqual({ processed: 1, resolved: 1, failed: 0, skippedConcurrent: 0 });
    expect(db.pendingStorageCleanup.update).toHaveBeenCalledWith({
      where: { id: "cleanup-1" },
      data: expect.objectContaining({ resolvedAt: expect.any(Date), claimedAt: null }),
    });
  });

  it("reintento fallido: incrementa attempts, registra error, establece nextRetryAt", async () => {
    mockDelete.mockRejectedValue(new Error("Still offline"));
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask({ attempts: 1 }),
    ]);

    const result = await runPendingCleanups(db);

    expect(result.failed).toBe(1);
    const updateCall = (db.pendingStorageCleanup.update as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(updateCall.data.attempts).toEqual({ increment: 1 });
    expect(updateCall.data.lastError).toBe("Still offline");
    expect(updateCall.data.nextRetryAt).toBeInstanceOf(Date);
    expect(updateCall.data.claimedAt).toBeNull();
  });

  it("backoff: nextRetryAt en el futuro es mayor para más intentos", async () => {
    mockDelete.mockRejectedValue(new Error("offline"));
    const before = Date.now();

    // attempts=0 → backoff = 2^1 * 60s = 120s
    const db0 = makeDb();
    (db0.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask({ id: "c0", attempts: 0 }),
    ]);
    await runPendingCleanups(db0);
    const retry0 = (db0.pendingStorageCleanup.update as ReturnType<typeof vi.fn>)
      .mock.calls[0][0].data.nextRetryAt as Date;

    // attempts=3 → backoff = 2^4 * 60s = 960s
    const db3 = makeDb();
    (db3.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask({ id: "c3", attempts: 3 }),
    ]);
    await runPendingCleanups(db3);
    const retry3 = (db3.pendingStorageCleanup.update as ReturnType<typeof vi.fn>)
      .mock.calls[0][0].data.nextRetryAt as Date;

    expect(retry3.getTime()).toBeGreaterThan(retry0.getTime());
    expect(retry0.getTime()).toBeGreaterThan(before);
  });

  it("control de concurrencia: si updateMany retorna count=0, salta la tarea", async () => {
    mockDelete.mockResolvedValue(undefined);
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask(),
    ]);
    // Simula que otro worker ya reclamó la tarea
    (db.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>)
      .mockResolvedValue({ count: 0 });

    const result = await runPendingCleanups(db);

    expect(result.skippedConcurrent).toBe(1);
    expect(result.processed).toBe(0);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("dos workers simultáneos: cada tarea se procesa exactamente una vez", async () => {
    mockDelete.mockResolvedValue(undefined);
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask({ id: "c1" }),
      pendingTask({ id: "c2", key: "prod/b.png" }),
    ]);

    // Primer worker reclama c1 exitosamente, segundo intenta reclamar c1 y falla
    let callCount = 0;
    (db.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>)
      .mockImplementation(async ({ where }: { where: { id: string } }) => {
        callCount++;
        // Worker A: c1 → OK, c2 → OK
        // Worker B: c1 → 0 (ya reclamado), c2 → 0 (ya reclamado)
        // Simulamos que las llamadas pares son del segundo worker
        const isSecondWorker = callCount > 2;
        return { count: isSecondWorker ? 0 : 1 };
      });

    // Ejecutar dos workers "simultáneamente"
    const [resA, resB] = await Promise.all([
      runPendingCleanups(db),
      runPendingCleanups(db),
    ]);

    // Entre los dos workers: 2 procesadas, 2 saltadas
    const totalProcessed = resA.processed + resB.processed;
    const totalSkipped = resA.skippedConcurrent + resB.skippedConcurrent;
    expect(totalProcessed).toBe(2);
    expect(totalSkipped).toBe(2);
  });

  it("reintento idempotente: archivo ya eliminado no falla (delete resuelve)", async () => {
    mockDelete.mockResolvedValue(undefined); // delete es idempotente
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask({ attempts: 2 }),
    ]);

    const result = await runPendingCleanups(db);
    expect(result.resolved).toBe(1);
  });

  it("tareas agotadas (attempts >= maxAttempts) no se procesan", async () => {
    // findMany ya filtra attempts < maxAttempts; simulamos que no devuelve nada
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const result = await runPendingCleanups(db);
    expect(result.processed).toBe(0);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("si BD falla al marcar resuelta, no lanza (archivo fue borrado igualmente)", async () => {
    mockDelete.mockResolvedValue(undefined);
    const db = makeDb();
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      pendingTask(),
    ]);
    (db.pendingStorageCleanup.update as ReturnType<typeof vi.fn>)
      .mockRejectedValue(new Error("DB flap"));

    await expect(runPendingCleanups(db)).resolves.toBeDefined();
  });

  it("lista vacía retorna ceros", async () => {
    const db = makeDb();
    const result = await runPendingCleanups(db);
    expect(result).toEqual({ processed: 0, resolved: 0, failed: 0, skippedConcurrent: 0 });
  });

  describe("runPendingCleanups — lease y recuperación", () => {
    // Nota: cleanup-worker.mjs tiene un modo DRY_RUN que, tras el fix, comprueba
    // la variable ANTES de llamar a updateMany.  El invariante es:
    //   DRY_RUN=true  → solo findMany (lectura); nunca updateMany/update.
    //   DRY_RUN=false → flujo completo con reclamo optimista.
    // La lib (runPendingCleanups) no tiene DRY_RUN; ese modo vive únicamente en
    // el script standalone.  Un test de integración del script requeriría extraer
    // runCleanup como función exportada (refactoring pendiente, no bloqueante).

    beforeEach(() => vi.clearAllMocks());

    it("tarea con claimedAt expirado puede ser recuperada (crash del worker)", async () => {
      mockDelete.mockResolvedValue(undefined);
      const db = makeDb();
      // claimedAt hace 11 minutos — supera el timeout de 10 min
      (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
        pendingTask({ claimedAt: new Date(Date.now() - 11 * 60 * 1000) }),
      ]);
      // Otro worker puede reclamar la tarea caducada
      (db.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>)
        .mockResolvedValue({ count: 1 });

      const result = await runPendingCleanups(db);

      expect(result.processed).toBe(1);
      expect(result.resolved).toBe(1);
    });

    it("dos workers en reclamación expirada: solo uno reclaims (bloqueo optimista)", async () => {
      mockDelete.mockResolvedValue(undefined);
      const db = makeDb();
      (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
        pendingTask({ claimedAt: new Date(Date.now() - 11 * 60 * 1000) }),
      ]);

      // Primer worker gana la carrera, el segundo llega tarde
      let callIndex = 0;
      (db.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>)
        .mockImplementation(async () => {
          callIndex++;
          return { count: callIndex === 1 ? 1 : 0 };
        });

      const [resA, resB] = await Promise.all([
        runPendingCleanups(db),
        runPendingCleanups(db),
      ]);

      const totalProcessed = resA.processed + resB.processed;
      const totalSkipped = resA.skippedConcurrent + resB.skippedConcurrent;
      expect(totalProcessed).toBe(1);
      expect(totalSkipped).toBe(1);
    });

    it("tarea con nextRetryAt en el futuro se omite sin incrementar attempts", async () => {
      mockDelete.mockResolvedValue(undefined);
      const db = makeDb();
      // findMany devuelve vacío porque el WHERE filtra nextRetryAt lte now
      (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

      const result = await runPendingCleanups(db);

      expect(result.processed).toBe(0);
      expect(mockDelete).not.toHaveBeenCalled();
    });

    it("file delete exitoso pero BD falla al marcar resuelta: idempotente en próximo ciclo", async () => {
      mockDelete.mockResolvedValue(undefined);
      const task = pendingTask();

      // — Primer ciclo —
      const db1 = makeDb();
      (db1.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([task]);
      (db1.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 1 });
      // BD falla al persistir resolvedAt
      (db1.pendingStorageCleanup.update as ReturnType<typeof vi.fn>)
        .mockRejectedValue(new Error("DB flap"));

      // No debe lanzar aunque BD falle
      await expect(runPendingCleanups(db1)).resolves.toBeDefined();

      // — Segundo ciclo (BD recuperada, tarea todavía no marcada como resuelta) —
      const db2 = makeDb();
      (db2.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([task]);
      (db2.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 1 });
      // Ahora BD responde bien; delete es idempotente (archivo ya no existe, resuelve igual)
      (db2.pendingStorageCleanup.update as ReturnType<typeof vi.fn>).mockResolvedValue({});

      const result2 = await runPendingCleanups(db2);
      expect(result2.resolved).toBe(1);
    });

    it("tarea con claimedAt reciente (no expirado) no puede ser reclamada por otro worker", async () => {
      mockDelete.mockResolvedValue(undefined);
      const db = makeDb();
      // claimedAt ahora mismo — dentro del timeout de 10 min
      (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
        pendingTask({ claimedAt: new Date() }),
      ]);
      // Reclamo fresco → otro worker no puede tomarlo
      (db.pendingStorageCleanup.updateMany as ReturnType<typeof vi.fn>)
        .mockResolvedValue({ count: 0 });

      const result = await runPendingCleanups(db);

      expect(result.skippedConcurrent).toBe(1);
    });
  });
});

// ── reconcileStorage ───────────────────────────────────────────────────────────

describe("reconcileStorage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sin huérfanos: todos los archivos tienen referencia en BD", async () => {
    mockList.mockResolvedValue(["prod-1/foto.jpg", "prod-1/portada.png"]);
    const db = makeDb();
    (db.productImage.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { key: "prod-1/foto.jpg", provider: "local" },
      { key: "prod-1/portada.png", provider: "local" },
    ]);

    const reports = await reconcileStorage(db);
    const local = reports.find((r) => r.provider === "local")!;

    expect(local.scanned).toBe(2);
    expect(local.referenced).toBe(2);
    expect(local.orphans).toHaveLength(0);
  });

  it("detecta archivos sin referencia en BD ni en pending cleanup como huérfanos", async () => {
    mockList.mockResolvedValue(["prod-1/valida.jpg", "prod-1/huerfana.jpg"]);
    const db = makeDb();
    (db.productImage.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { key: "prod-1/valida.jpg", provider: "local" },
    ]);
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const reports = await reconcileStorage(db);
    const local = reports.find((r) => r.provider === "local")!;

    expect(local.orphans).toHaveLength(1);
    expect(local.orphans[0].key).toBe("prod-1/huerfana.jpg");
  });

  it("archivos en pending cleanup no se cuentan como huérfanos (están pendientes de borrado)", async () => {
    mockList.mockResolvedValue(["prod-1/pendiente.jpg"]);
    const db = makeDb();
    (db.productImage.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { key: "prod-1/pendiente.jpg", provider: "local" },
    ]);

    const reports = await reconcileStorage(db);
    const local = reports.find((r) => r.provider === "local")!;

    expect(local.pendingCleanup).toBe(1);
    expect(local.orphans).toHaveLength(0);
  });

  it("archivos recientes (dentro del período de seguridad) se marcan como no seguros para borrar", async () => {
    mockList.mockResolvedValue(["prod-1/reciente.jpg"]);
    // mtime devuelve ahora mismo → el archivo es muy reciente
    mockMtime.mockResolvedValueOnce(new Date());
    const db = makeDb();
    (db.productImage.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const reports = await reconcileStorage(db, { safetyPeriodMs: 60_000 });
    const local = reports.find((r) => r.provider === "local")!;

    expect(local.orphans[0].safeToDelete).toBe(false);
  });

  it("provider sin list() retorna listSupported=false en el informe", async () => {
    // spaces driver no implementa list() en el mock
    const db = makeDb();
    (db.productImage.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.pendingStorageCleanup.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const reports = await reconcileStorage(db);
    const spaces = reports.find((r) => r.provider === "spaces")!;

    expect(spaces.listSupported).toBe(false);
    expect(spaces.note).toContain("spaces");
  });
});
