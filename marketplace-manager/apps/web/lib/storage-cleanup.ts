/**
 * storage-cleanup — compensación, eliminación diferida y reconciliación de almacenamiento.
 *
 * TRES ESCENARIOS QUE CREA TAREAS EN pending_storage_cleanups:
 *
 *   1. upload_compensation: storage.upload OK → db.$transaction FALLA
 *      Archivo en storage sin registro en BD. compensateUploads() lo elimina o
 *      lo deja pendiente si storage también falla.
 *
 *   2. delete_pending: DELETE atómico — productImage eliminado de BD en una
 *      transacción, archivo pendiente de borrado físico. No puede haber referencia
 *      rota porque la BD ya no tiene el registro.
 *
 *   3. delete_failed: flujo legacy donde storage falló y se registró manualmente.
 *
 * GARANTÍAS DEL WORKER (runPendingCleanups):
 *   - Idempotente: eliminar un archivo ya eliminado no falla.
 *   - Seguro ante concurrencia: usa bloqueo optimista vía claimedAt + updateMany.
 *   - Backoff exponencial: espera 2^n minutos entre intentos (max 1h).
 *   - Fallos agotados: attempts ≥ maxAttempts → tarea excluida, visible en /api/admin.
 */

import { getDriverForProvider, getStorageDriver } from "./storage";
import type { UploadedFile, StorageDriver } from "./storage";
import type { PrismaClient } from "@prisma/client";

// ── Constantes ─────────────────────────────────────────────────────────────────

const MAX_ATTEMPTS = 5;
/** Si un worker reclamó una tarea y no la resolvió en este tiempo, otro puede tomarla. */
const CLAIM_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos

/** Tiempo mínimo entre el upload y considerarlo "huérfano" en la reconciliación. */
const DEFAULT_SAFETY_PERIOD_MS = 5 * 60 * 1000; // 5 minutos

// ── Backoff ────────────────────────────────────────────────────────────────────

/** Espera mínima antes del próximo intento: 2^n minutos, máximo 1 hora. */
function backoffMs(attempts: number): number {
  return Math.min(Math.pow(2, attempts) * 60_000, 60 * 60_000);
}

// ── Tipos públicos ─────────────────────────────────────────────────────────────

export interface CompensationResult {
  deleted: number;
  pendingCreated: number;
  doubleFailures: number;
}

export interface CleanupRunResult {
  processed: number;
  resolved: number;
  failed: number;
  skippedConcurrent: number;
}

export interface OrphanEntry {
  key: string;
  provider: string;
  ageMs: number | null;
  safeToDelete: boolean; // no es reciente Y no tiene tarea pendiente
}

export interface ReconcileReport {
  provider: string;
  listSupported: boolean;
  scanned: number;
  referenced: number;
  pendingCleanup: number;
  orphans: OrphanEntry[];
  note?: string;
}

// ── compensateUploads ──────────────────────────────────────────────────────────

/**
 * Intenta eliminar del almacenamiento cada archivo de la lista.
 * Para los que fallen, persiste en pending_storage_cleanups.
 * No lanza — el llamante maneja el error de la operación principal.
 */
export async function compensateUploads(
  uploads: UploadedFile[],
  db: PrismaClient,
): Promise<CompensationResult> {
  let deleted = 0;
  let pendingCreated = 0;
  let doubleFailures = 0;

  for (const { key, provider } of uploads) {
    try {
      const driver = getDriverForProvider(provider);
      await driver.delete(key);
      deleted++;
    } catch (deleteErr) {
      const lastError =
        deleteErr instanceof Error ? deleteErr.message : String(deleteErr);
      console.error(
        `[compensateUploads] No se pudo eliminar "${key}" (${provider}): ${lastError}. Registrando tarea pendiente.`,
      );
      await db.pendingStorageCleanup
        .create({ data: { key, provider, reason: "upload_compensation", lastError } })
        .then(() => { pendingCreated++; })
        .catch((createErr) => {
          doubleFailures++;
          console.error(
            `[compensateUploads] No se pudo registrar tarea para "${key}":`,
            createErr instanceof Error ? createErr.message : String(createErr),
          );
        });
    }
  }

  return { deleted, pendingCreated, doubleFailures };
}

// ── recordDeleteFailure ────────────────────────────────────────────────────────

/** Persiste un fallo de eliminación de storage. No lanza. */
export async function recordDeleteFailure(
  key: string,
  provider: string,
  error: unknown,
  db: PrismaClient,
): Promise<void> {
  const lastError = error instanceof Error ? error.message : String(error);
  console.error(
    `[recordDeleteFailure] Fallo de storage para "${key}" (${provider}): ${lastError}. Registrando tarea diferida.`,
  );
  await db.pendingStorageCleanup
    .create({ data: { key, provider, reason: "delete_failed", lastError } })
    .catch((createErr) => {
      console.error(
        `[recordDeleteFailure] No se pudo registrar tarea para "${key}":`,
        createErr instanceof Error ? createErr.message : String(createErr),
      );
    });
}

// ── runPendingCleanups ─────────────────────────────────────────────────────────

/**
 * Procesa tareas pendientes con:
 *   - Bloqueo optimista via claimedAt: dos workers simultáneos no procesan la misma tarea.
 *   - Backoff exponencial via nextRetryAt: 2^n minutos entre intentos.
 *   - Idempotencia: eliminar un archivo ya eliminado no produce error.
 */
export async function runPendingCleanups(
  db: PrismaClient,
): Promise<CleanupRunResult> {
  const now = new Date();
  const claimExpiry = new Date(now.getTime() - CLAIM_TIMEOUT_MS);

  const tasks = await db.pendingStorageCleanup.findMany({
    where: {
      resolvedAt: null,
      attempts: { lt: MAX_ATTEMPTS },
      AND: [
        {
          OR: [
            { claimedAt: null },
            { claimedAt: { lt: claimExpiry } }, // reclamo caducado
          ],
        },
        {
          OR: [
            { nextRetryAt: null },
            { nextRetryAt: { lte: now } },
          ],
        },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  let processed = 0;
  let resolved = 0;
  let failed = 0;
  let skippedConcurrent = 0;

  for (const task of tasks) {
    // Bloqueo optimista: solo proceder si logramos reclamar la tarea
    const claimed = await db.pendingStorageCleanup.updateMany({
      where: {
        id: task.id,
        resolvedAt: null,
        OR: [
          { claimedAt: null },
          { claimedAt: { lt: claimExpiry } },
        ],
      },
      data: { claimedAt: now },
    });

    if (claimed.count === 0) {
      // Otro worker ya tomó esta tarea
      skippedConcurrent++;
      continue;
    }

    processed++;

    try {
      const driver = getDriverForProvider(task.provider);
      await driver.delete(task.key);

      await db.pendingStorageCleanup
        .update({
          where: { id: task.id },
          data: { resolvedAt: new Date(), claimedAt: null },
        })
        .catch(() => {
          // El archivo fue eliminado aunque no podamos marcar como resuelto.
          // El próximo ciclo lo reintentará (idempotente).
        });
      resolved++;
    } catch (err) {
      const lastError = err instanceof Error ? err.message : String(err);
      const nextAttempts = task.attempts + 1;
      await db.pendingStorageCleanup
        .update({
          where: { id: task.id },
          data: {
            attempts: { increment: 1 },
            lastError,
            claimedAt: null,
            nextRetryAt: new Date(Date.now() + backoffMs(nextAttempts)),
          },
        })
        .catch(() => { /* lo mejor que podemos hacer es no lanzar */ });
      failed++;
    }
  }

  return { processed, resolved, failed, skippedConcurrent };
}

// ── reconcileStorage ───────────────────────────────────────────────────────────

/**
 * Audita el estado del almacenamiento comparando los archivos físicos con
 * las referencias en PostgreSQL.
 *
 * NUNCA elimina archivos — solo reporta.
 *
 * Para imprimir limpio en logs administrativos o mostrar en la UI de /api/admin.
 */
export async function reconcileStorage(
  db: PrismaClient,
  options: { safetyPeriodMs?: number } = {},
): Promise<ReconcileReport[]> {
  const safetyPeriodMs = options.safetyPeriodMs ?? DEFAULT_SAFETY_PERIOD_MS;
  const reports: ReconcileReport[] = [];

  // Recopilar datos de BD una sola vez
  const [dbKeys, pendingKeys] = await Promise.all([
    db.productImage
      .findMany({ select: { key: true, provider: true } })
      .then((rows) => new Set(rows.map((r) => r.key).filter(Boolean) as string[])),
    db.pendingStorageCleanup
      .findMany({
        where: { resolvedAt: null },
        select: { key: true, provider: true },
      })
      .then((rows) => new Set(rows.map((r) => r.key))),
  ]);

  // Agrupar providers a revisar
  const drivers: Array<{ provider: string; driver: StorageDriver }> = [
    { provider: "local", driver: getDriverForProvider("local") },
    { provider: "spaces", driver: getDriverForProvider("spaces") },
  ];

  for (const { provider, driver } of drivers) {
    if (!driver.list) {
      reports.push({
        provider,
        listSupported: false,
        scanned: 0,
        referenced: 0,
        pendingCleanup: 0,
        orphans: [],
        note: `El driver "${provider}" no implementa list(). Reconciliación no disponible para este proveedor.`,
      });
      continue;
    }

    const allKeys = await driver.list();
    const orphans: OrphanEntry[] = [];
    let referenced = 0;
    let pendingCleanup = 0;

    for (const key of allKeys) {
      if (dbKeys.has(key)) {
        referenced++;
        continue;
      }
      if (pendingKeys.has(key)) {
        pendingCleanup++;
        continue;
      }

      // Archivo huérfano: no referenciado en BD ni en pending cleanup
      let ageMs: number | null = null;
      if ("mtime" in driver && typeof driver.mtime === "function") {
        const mtime = await (driver as { mtime(k: string): Promise<Date | null> }).mtime(key);
        if (mtime) ageMs = Date.now() - mtime.getTime();
      }

      const isRecent = ageMs !== null && ageMs < safetyPeriodMs;
      orphans.push({
        key,
        provider,
        ageMs,
        safeToDelete: !isRecent,
      });
    }

    reports.push({
      provider,
      listSupported: true,
      scanned: allKeys.length,
      referenced,
      pendingCleanup,
      orphans,
    });
  }

  return reports;
}
