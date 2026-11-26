// NOTA: Las imágenes solo se sincronizan si tienen URLs públicas (https://).
// Las fotos subidas al Publicador están en /uploads/ (accesibles en localhost:3001)
// pero NO desde el dominio de Disfraces Mary.
// Para sincronizar fotos correctamente, deben estar en un CDN o almacenamiento
// compartido (S3, Cloudinary, etc.).

/**
 * Servicio de sincronización con Disfraces Mary.
 * - Idempotente: nunca crea duplicados
 * - Best-effort: encola si falla, no bloquea el flujo principal
 * - Cola persistente: SyncQueue en SQLite
 */
import { db } from "@/lib/db";

const DM_API = process.env.DISFRACES_MARY_API_URL?.replace(/\/$/, "");
const DM_KEY = process.env.DISFRACES_MARY_SYNC_KEY;
const TIMEOUT_MS = 8000;

export function isSyncConfigured(): boolean {
  return Boolean(DM_API && DM_KEY);
}

function dmHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json",
    "X-Sync-Key": DM_KEY!,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface DmSyncProductInput {
  name: string;
  description?: string;
  price: number;
  category?: string;
  tags?: string[];
  images?: string[];
  sizes?: string[];
  stock?: number;
}

export interface DmSyncUpdateInput {
  active?: boolean;
  stock?: number;
  images?: string[];
}

// ─── Crear producto ───────────────────────────────────────────────────────────

export async function syncCreateProduct(
  productId: string,
  input: DmSyncProductInput
): Promise<number | null> {
  if (!isSyncConfigured()) return null;

  try {
    const res = await fetchWithTimeout(`${DM_API}/api/sync/product`, {
      method: "POST",
      headers: dmHeaders(),
      body: JSON.stringify({ ...input, _marketplaceId: productId }),
    });

    if (!res.ok) {
      const text = await res.text();
      await enqueue(productId, "create", input, `HTTP ${res.status}: ${text}`);
      return null;
    }

    const data = await res.json();
    return data.id ?? null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await enqueue(productId, "create", input, msg);
    return null;
  }
}

// ─── Actualizar producto ──────────────────────────────────────────────────────

export async function syncUpdateProduct(
  productId: string,
  dmId: number,
  input: DmSyncUpdateInput
): Promise<boolean> {
  if (!isSyncConfigured()) return false;

  try {
    const res = await fetchWithTimeout(`${DM_API}/api/sync/product/${dmId}`, {
      method: "PATCH",
      headers: dmHeaders(),
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const text = await res.text();
      const op = input.images ? "update_images" : "update_status";
      await enqueue(productId, op, { dmId, ...input }, `HTTP ${res.status}: ${text}`);
      return false;
    }

    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const op = input.images ? "update_images" : "update_status";
    await enqueue(productId, op, { dmId, ...input }, msg);
    return false;
  }
}

// ─── Cola de sincronización ────────────────────────────────────────────────────

async function enqueue(
  productId: string,
  operation: string,
  payload: object,
  error: string
): Promise<void> {
  try {
    await db.syncQueue.create({
      data: {
        productId,
        operation,
        payload: JSON.stringify(payload),
        status: "PENDING",
        lastError: error,
        attempts: 1,
      },
    });
    console.error(`[DM sync] enqueued ${operation} for product ${productId}:`, error);
  } catch (dbErr) {
    console.error("[DM sync] failed to enqueue:", dbErr);
  }
}

// ─── Procesar cola (llamar desde un cron o endpoint admin) ────────────────────

export async function processSyncQueue(): Promise<{ processed: number; failed: number }> {
  if (!isSyncConfigured()) return { processed: 0, failed: 0 };

  const pending = await db.syncQueue.findMany({
    where: { status: "PENDING", attempts: { lt: 3 } },
    orderBy: { scheduledAt: "asc" },
    take: 20,
  });

  let processed = 0;
  let failed = 0;

  for (const item of pending) {
    const payload = JSON.parse(item.payload);
    let success = false;

    try {
      if (item.operation === "create") {
        const product = await db.product.findUnique({
          where: { id: item.productId },
          select: { disfracesMaryCopyId: true },
        });
        // Si ya fue creado por otro intento, marcar como done
        if (product?.disfracesMaryCopyId) {
          await db.syncQueue.update({ where: { id: item.id }, data: { status: "DONE", doneAt: new Date() } });
          processed++;
          continue;
        }

        const res = await fetchWithTimeout(`${DM_API}/api/sync/product`, {
          method: "POST",
          headers: dmHeaders(),
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.id) {
            await db.product.update({
              where: { id: item.productId },
              data: { disfracesMaryCopyId: data.id },
            });
            success = true;
          }
        }
      } else if (item.operation === "update_status" || item.operation === "update_images") {
        const { dmId, ...update } = payload;
        if (!dmId) {
          // dmId desconocido — intentar obtenerlo
          const product = await db.product.findUnique({
            where: { id: item.productId },
            select: { disfracesMaryCopyId: true },
          });
          if (!product?.disfracesMaryCopyId) {
            await db.syncQueue.update({
              where: { id: item.id },
              data: { status: "FAILED", lastError: "dmId no disponible", attempts: { increment: 1 } },
            });
            failed++;
            continue;
          }
          payload.dmId = product.disfracesMaryCopyId;
        }
        const res = await fetchWithTimeout(`${DM_API}/api/sync/product/${payload.dmId}`, {
          method: "PATCH",
          headers: dmHeaders(),
          body: JSON.stringify(update),
        });
        success = res.ok;
      }
    } catch {
      success = false;
    }

    if (success) {
      await db.syncQueue.update({ where: { id: item.id }, data: { status: "DONE", doneAt: new Date(), attempts: { increment: 1 } } });
      processed++;
    } else {
      const newAttempts = item.attempts + 1;
      await db.syncQueue.update({
        where: { id: item.id },
        data: {
          status: newAttempts >= 3 ? "FAILED" : "PENDING",
          attempts: newAttempts,
          scheduledAt: new Date(Date.now() + newAttempts * 60_000), // backoff lineal
        },
      });
      if (newAttempts >= 3) failed++;
    }
  }

  return { processed, failed };
}
