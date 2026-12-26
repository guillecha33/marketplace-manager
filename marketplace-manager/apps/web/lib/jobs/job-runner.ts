/**
 * Job Runner — infraestructura centralizada de procesamiento de tareas.
 *
 * Patrón: claim → process → complete/fail con reintentos exponenciales.
 * Reutilizable para cualquier cola (SyncQueue, PublishQueue, etc.)
 */

export interface JobConfig<T> {
  /** Nombre del job para logging */
  name: string;
  /** Función que obtiene items pendientes */
  fetchPending: () => Promise<T[]>;
  /** Función que procesa un item individual */
  process: (item: T) => Promise<void>;
  /** Función que marca un item como completado */
  markDone: (item: T) => Promise<void>;
  /** Función que marca un item como fallido con error */
  markFailed: (item: T, error: string, attempts: number) => Promise<void>;
  /** Extrae el número de intentos del item */
  getAttempts: (item: T) => number;
  /** Máximo de intentos antes de dead-letter */
  maxAttempts: number;
  /** Extrae un ID para logging */
  getId: (item: T) => string;
}

export interface JobResult {
  processed: number;
  succeeded: number;
  failed: number;
  errors: { id: string; error: string }[];
}

/**
 * Ejecuta un lote de jobs pendientes con reintentos y manejo de errores.
 */
export async function runJobs<T>(config: JobConfig<T>): Promise<JobResult> {
  const result: JobResult = { processed: 0, succeeded: 0, failed: 0, errors: [] };

  let items: T[];
  try {
    items = await config.fetchPending();
  } catch (error) {
    console.error(`[${config.name}] Error al obtener items pendientes:`, error);
    return result;
  }

  for (const item of items) {
    result.processed++;
    const id = config.getId(item);
    const attempts = config.getAttempts(item) + 1;

    try {
      await config.process(item);
      await config.markDone(item);
      result.succeeded++;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error(`[${config.name}] Error procesando ${id} (intento ${attempts}):`, errorMsg);

      try {
        await config.markFailed(item, errorMsg, attempts);
      } catch (markError) {
        console.error(`[${config.name}] Error al marcar fallido ${id}:`, markError);
      }

      result.failed++;
      result.errors.push({ id, error: errorMsg });
    }
  }

  if (result.processed > 0) {
    console.log(
      `[${config.name}] Procesados: ${result.processed}, OK: ${result.succeeded}, Fallidos: ${result.failed}`
    );
  }

  return result;
}

/**
 * Calcula el backoff exponencial para reintentos.
 * Base: 30s, luego 1m, 2m, 4m, 8m, etc.
 */
export function exponentialBackoff(attempts: number, baseMs = 30000): Date {
  const delayMs = baseMs * Math.pow(2, attempts - 1);
  const jitter = Math.random() * delayMs * 0.1; // 10% jitter
  return new Date(Date.now() + delayMs + jitter);
}
