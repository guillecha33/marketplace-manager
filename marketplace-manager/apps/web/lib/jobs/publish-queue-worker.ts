/**
 * Worker para la cola de publicaciones.
 * Procesa items "queued" cuya scheduledAt ha pasado (o es null).
 * Los marca como "ready" para que el usuario los publique manualmente.
 *
 * Para publicaciones automáticas (futuro), el worker llamaría a la API
 * de la plataforma correspondiente.
 */
import { db } from "@/lib/db";
import { runJobs, type JobResult } from "./job-runner";

interface QueueItem {
  id: string;
  productId: string;
  platform: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  scheduledAt: Date | null;
}

export async function processPublishQueue(): Promise<JobResult> {
  return runJobs<QueueItem>({
    name: "PublishQueue",
    maxAttempts: 3,

    fetchPending: async () => {
      return db.publishQueue.findMany({
        where: {
          status: "queued",
          OR: [
            { scheduledAt: null },
            { scheduledAt: { lte: new Date() } },
          ],
        },
        orderBy: { createdAt: "asc" },
        take: 20,
      });
    },

    process: async (item) => {
      // Por ahora, marcar como "ready" para publicación asistida.
      // En el futuro, aquí se llamaría a la API de la plataforma.
      await db.publishQueue.update({
        where: { id: item.id },
        data: { status: "ready" },
      });
    },

    markDone: async (item) => {
      // Ya se actualizó en process
      console.log(`[PublishQueue] ${item.id} → ready (${item.platform})`);
    },

    markFailed: async (item, error, attempts) => {
      const isFinal = attempts >= item.maxAttempts;
      await db.publishQueue.update({
        where: { id: item.id },
        data: {
          status: isFinal ? "failed" : "queued",
          lastError: error,
          attempts,
        },
      });
    },

    getAttempts: (item) => item.attempts,
    getId: (item) => item.id,
  });
}
