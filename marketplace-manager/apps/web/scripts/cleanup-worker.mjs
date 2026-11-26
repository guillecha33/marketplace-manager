/**
 * cleanup-worker.mjs — Worker autónomo de limpieza de almacenamiento.
 *
 * DISEÑO IMPORTANTE: este script es intencionalmente auto-contenido.
 * No importa nada de lib/ porque lib/*.ts se compila dentro del bundle de
 * Next.js (server.js) y NO existe como archivo separado en el standalone.
 * Las únicas dependencias son:
 *   - @prisma/client          (incluido explícitamente en el standalone)
 *   - @aws-sdk/client-s3      (incluido vía serverExternalPackages en next.config)
 *   - node:fs/promises        (built-in de Node.js)
 *   - node:path               (built-in de Node.js)
 *
 * La lógica de cleanup es una reimplementación directa de runPendingCleanups()
 * de lib/storage-cleanup.ts. Si cambias esa función, actualiza también este script.
 *
 * Uso:
 *   node /var/www/publicador/current/scripts/cleanup-worker.mjs
 *
 * Variables de entorno requeridas:
 *   DATABASE_URL   — conexión a PostgreSQL
 *   UPLOAD_DIR     — directorio local de uploads (si provider="local")
 *
 * Variables opcionales (si provider="spaces"):
 *   DO_SPACES_KEY
 *   DO_SPACES_SECRET
 *   DO_SPACES_REGION
 *   DO_SPACES_BUCKET
 *
 *   CLEANUP_DRY_RUN=1 — informa pero no elimina archivos ni escribe en BD (ni reclama tareas)
 */

import { PrismaClient } from "@prisma/client";
import { realpathSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// ── Constantes (deben coincidir con storage-cleanup.ts) ────────────────────

const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 10;
const CLAIM_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos

function backoffMs(attempts) {
  return Math.min(Math.pow(2, attempts) * 60_000, 60 * 60_000);
}

// ── Validaciones de entorno ─────────────────────────────────────────────────

const DRY_RUN = process.env.CLEANUP_DRY_RUN === "1";
const LOG_PREFIX = "[cleanup-worker]";

function log(...args) {
  console.log(new Date().toISOString(), LOG_PREFIX, ...args);
}
function logError(...args) {
  console.error(new Date().toISOString(), LOG_PREFIX, "ERROR", ...args);
}

// ── Eliminación local (con protección de path traversal) ───────────────────

async function deleteLocal(key) {
  const uploadDir = process.env.UPLOAD_DIR;
  if (!uploadDir) throw new Error("UPLOAD_DIR no configurado");

  const baseResolved = resolve(uploadDir);
  const resolved = resolve(uploadDir, key);

  // Protección de path traversal: mismo criterio que LocalDriver
  if (!resolved.startsWith(baseResolved + sep) && resolved !== baseResolved) {
    throw new Error(`Path traversal detectado en key de eliminación: "${key}"`);
  }

  try {
    await unlink(resolved);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    // ENOENT: archivo ya eliminado — idempotente, no es error
  }
}

// ── Eliminación en Spaces (S3) ─────────────────────────────────────────────

async function deleteSpaces(key) {
  const region = process.env.DO_SPACES_REGION;
  const bucket = process.env.DO_SPACES_BUCKET;
  const accessKeyId = process.env.DO_SPACES_KEY;
  const secretAccessKey = process.env.DO_SPACES_SECRET;

  if (!region || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Faltan variables de entorno para Spaces: DO_SPACES_REGION, DO_SPACES_BUCKET, DO_SPACES_KEY, DO_SPACES_SECRET"
    );
  }

  // Importación dinámica: @aws-sdk/client-s3 está en node_modules del standalone
  const { S3Client, DeleteObjectCommand } = await import("@aws-sdk/client-s3");

  const client = new S3Client({
    region,
    endpoint: `https://${region}.digitaloceanspaces.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

// ── Dispatcher de provider ─────────────────────────────────────────────────

async function deleteFile(key, provider) {
  if (provider === "spaces") {
    await deleteSpaces(key);
  } else {
    // local (default)
    await deleteLocal(key);
  }
}

// ── Loop de limpieza ───────────────────────────────────────────────────────

export async function runCleanup(db, { dryRun = DRY_RUN } = {}) {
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
            { claimedAt: { lt: claimExpiry } },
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
    take: BATCH_SIZE,
  });

  let processed = 0;
  let resolved = 0;
  let failed = 0;
  let skippedConcurrent = 0;

  for (const task of tasks) {
    // En DRY_RUN no se escribe nada en BD: ni se reclama ni se libera.
    if (dryRun) {
      log(`DRY RUN: tarea ${task.id} key="${task.key}" provider=${task.provider} — no ejecutada`);
      processed++;
      continue;
    }

    // Bloqueo optimista: solo proceder si logramos reclamar la tarea.
    // Si otro worker ya la tomó (claimedAt reciente), saltamos.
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
      skippedConcurrent++;
      continue;
    }

    processed++;

    try {
      await deleteFile(task.key, task.provider);

      await db.pendingStorageCleanup
        .update({
          where: { id: task.id },
          data: { resolvedAt: new Date(), claimedAt: null },
        })
        .catch(() => {
          // El archivo fue eliminado aunque no podamos marcar como resuelto.
          // El próximo ciclo lo verá como ya eliminado (ENOENT → idempotente).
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
        .catch(() => {});

      failed++;
      logError(`Fallo en tarea ${task.id} key="${task.key}": ${lastError}`);
    }
  }

  return { processed, resolved, failed, skippedConcurrent };
}

// ── Punto de entrada ───────────────────────────────────────────────────────
// Guardia: solo ejecutar cuando este archivo es el punto de entrada directo.
// Compara rutas físicas resueltas para soportar invocación mediante symlinks
// (p.ej. node /var/www/publicador/current/scripts/cleanup-worker.mjs).

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(process.argv[1])
    );
  } catch {
    return false;
  }
}

if (isMainModule()) {
  if (!process.env.DATABASE_URL) {
    logError("DATABASE_URL no está configurada. Abortando.");
    process.exit(1);
  }

  log(`Iniciando ciclo de limpieza...${DRY_RUN ? " (DRY RUN)" : ""}`);

  const db = new PrismaClient({ log: [] });
  let exitCode = 0;

  try {
    await db.$connect();
    log("Conectado a PostgreSQL.");

    const result = await runCleanup(db);

    log(
      `Ciclo completado. ` +
      `processed=${result.processed} resolved=${result.resolved} ` +
      `failed=${result.failed} skippedConcurrent=${result.skippedConcurrent}`
    );

    if (result.failed > 0) {
      logError(
        `${result.failed} tarea(s) fallaron. ` +
        "Revisar /api/admin/storage-cleanup para detalles."
      );
    }

    // Alertar si hay tareas que agotaron sus intentos máximos
    const exhausted = await db.pendingStorageCleanup.count({
      where: { resolvedAt: null, attempts: { gte: MAX_ATTEMPTS } },
    });
    if (exhausted > 0) {
      logError(
        `${exhausted} tarea(s) agotaron sus ${MAX_ATTEMPTS} intentos. ` +
        "Intervención manual necesaria en /api/admin/storage-cleanup."
      );
    }

  } catch (err) {
    logError("Error fatal durante el ciclo de limpieza:", err.message);
    exitCode = 1;
  } finally {
    await db.$disconnect();
    log("Desconectado de PostgreSQL.");
  }

  process.exit(exitCode);
}
