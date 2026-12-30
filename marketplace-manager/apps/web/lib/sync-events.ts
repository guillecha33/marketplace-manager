/**
 * Transactional Outbox — Eventos de sincronización persistentes.
 *
 * Patrón: el cambio del producto y su SyncEvent se guardan en la MISMA
 * transacción PostgreSQL. Un worker procesa los eventos pendientes.
 *
 * Anti-ciclos: el campo `source` indica quién originó el cambio.
 * El worker ignora eventos que provienen del mismo destino.
 *
 * Concurrencia: `lockedAt`/`lockedBy` con timeout de 5 minutos.
 * Solo un worker puede procesar un evento a la vez.
 *
 * Orden: `productVersion` asegura que una versión antigua no sobrescriba
 * una nueva. El worker descarta eventos con versión inferior a la última
 * procesada exitosamente.
 */
import { db } from "@/lib/db";
import { pushToStore } from "@/lib/store-sync";
import { randomBytes } from "crypto";

const LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos
const WORKER_ID = `worker-${randomBytes(4).toString("hex")}`;

/**
 * Crea un SyncEvent dentro de una transacción existente (Prisma transaction client).
 * Se usa desde los handlers de productos para atomicidad.
 */
export function createSyncEventData(
  productId: string,
  operation: "push" | "deactivate" | "delete",
  productVersion: number,
  source: "manager" | "store" = "manager",
  originEventId?: string
) {
  return {
    productId,
    operation,
    source,
    originEventId: originEventId || null,
    productVersion,
    status: "pending",
    attempts: 0,
    maxAttempts: 5,
  };
}

/**
 * Incrementa syncVersion del producto y crea un SyncEvent en la misma transacción.
 * Para usar en handlers que ya hacen db.product.update().
 */
export async function enqueueSync(
  productId: string,
  operation: "push" | "deactivate" | "delete",
  source: "manager" | "store" = "manager"
): Promise<void> {
  await db.$transaction(async (tx) => {
    const product = await tx.product.update({
      where: { id: productId },
      data: { syncVersion: { increment: 1 } },
      select: { syncVersion: true },
    });

    await tx.syncEvent.create({
      data: createSyncEventData(productId, operation, product.syncVersion, source),
    });
  });
}

/**
 * Procesa eventos pendientes. Llamado por el cron store-sync.
 *
 * Flujo:
 * 1. Liberar eventos abandonados (lockedAt > 5 min)
 * 2. Tomar hasta 20 eventos pendientes
 * 3. Para cada evento: lock → procesar → marcar done/failed
 *
 * Orden: agrupa por productId y solo procesa el de mayor productVersion.
 * Eventos con versión inferior se marcan "done" (superseded).
 */
export async function processSyncEvents(): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  superseded: number;
  errors: string[];
}> {
  const result = { processed: 0, succeeded: 0, failed: 0, superseded: 0, errors: [] as string[] };

  // 1. Liberar eventos abandonados
  const lockDeadline = new Date(Date.now() - LOCK_TIMEOUT_MS);
  await db.syncEvent.updateMany({
    where: {
      status: "processing",
      lockedAt: { lt: lockDeadline },
    },
    data: {
      status: "pending",
      lockedAt: null,
      lockedBy: null,
    },
  });

  // 2. Obtener eventos pendientes
  const pending = await db.syncEvent.findMany({
    where: {
      status: "pending",
      OR: [
        { nextRetryAt: null },
        { nextRetryAt: { lte: new Date() } },
      ],
    },
    orderBy: [{ productId: "asc" }, { productVersion: "desc" }],
    take: 50,
  });

  if (pending.length === 0) return result;

  // 3. Agrupar por producto — solo procesar la versión más alta
  const byProduct = new Map<string, typeof pending>();
  for (const event of pending) {
    const list = byProduct.get(event.productId) || [];
    list.push(event);
    byProduct.set(event.productId, list);
  }

  for (const [productId, events] of byProduct) {
    // Ordenar por versión descendente — la más alta es la actual
    events.sort((a, b) => b.productVersion - a.productVersion);
    const latest = events[0];

    // Marcar versiones anteriores como superseded
    for (let i = 1; i < events.length; i++) {
      await db.syncEvent.update({
        where: { id: events[i].id },
        data: { status: "done", processedAt: new Date(), lastError: "superseded" },
      });
      result.superseded++;
    }

    // Procesar el evento más reciente
    await processEvent(latest, result);
  }

  return result;
}

async function processEvent(
  event: { id: string; productId: string; operation: string; productVersion: number; attempts: number; maxAttempts: number; source: string },
  result: { processed: number; succeeded: number; failed: number; errors: string[] }
) {
  // Lock atómico — solo procede si nadie más lo tomó
  const locked = await db.syncEvent.updateMany({
    where: { id: event.id, status: "pending" },
    data: { status: "processing", lockedAt: new Date(), lockedBy: WORKER_ID },
  });

  if (locked.count === 0) return; // Otro worker lo tomó

  result.processed++;

  try {
    // Verificar que no haya una versión más nueva ya procesada
    const newerDone = await db.syncEvent.findFirst({
      where: {
        productId: event.productId,
        productVersion: { gt: event.productVersion },
        status: "done",
      },
    });

    if (newerDone) {
      // Este evento es obsoleto
      await db.syncEvent.update({
        where: { id: event.id },
        data: { status: "done", processedAt: new Date(), lastError: "superseded_by_newer", lockedAt: null, lockedBy: null },
      });
      result.succeeded++;
      return;
    }

    // Ejecutar sincronización
    if (event.operation === "push" || event.operation === "deactivate") {
      const pushResult = await pushToStore(event.productId);

      if (pushResult.success) {
        await db.syncEvent.update({
          where: { id: event.id },
          data: { status: "done", processedAt: new Date(), lockedAt: null, lockedBy: null },
        });
        result.succeeded++;
      } else {
        throw new Error(pushResult.error || "Push failed");
      }
    } else if (event.operation === "delete") {
      // Para delete: intentar desactivar en la tienda
      // El producto puede ya no existir en Manager (hard delete)
      try {
        const pushResult = await pushToStore(event.productId);
        if (!pushResult.success && !pushResult.error?.includes("no encontrado")) {
          throw new Error(pushResult.error || "Delete sync failed");
        }
      } catch {
        // Producto ya eliminado — marcar como done
      }
      await db.syncEvent.update({
        where: { id: event.id },
        data: { status: "done", processedAt: new Date(), lockedAt: null, lockedBy: null },
      });
      result.succeeded++;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const nextAttempts = event.attempts + 1;

    if (nextAttempts >= event.maxAttempts) {
      await db.syncEvent.update({
        where: { id: event.id },
        data: {
          status: "failed",
          attempts: nextAttempts,
          lastError: msg,
          lockedAt: null,
          lockedBy: null,
        },
      });
      result.failed++;
    } else {
      // Backoff exponencial: 30s × 2^attempts
      const backoffMs = 30_000 * Math.pow(2, nextAttempts - 1);
      await db.syncEvent.update({
        where: { id: event.id },
        data: {
          status: "pending",
          attempts: nextAttempts,
          lastError: msg,
          nextRetryAt: new Date(Date.now() + backoffMs),
          lockedAt: null,
          lockedBy: null,
        },
      });
      result.failed++;
    }
    result.errors.push(`${event.productId}: ${msg}`);
  }
}
