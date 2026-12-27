# Workers y Automatizaciones

## Infraestructura

Runner genérico en `lib/jobs/job-runner.ts`:
- Patrón: claim → process → complete/fail
- Reintentos exponenciales hasta `maxAttempts`
- Dead-letter: items que excedan maxAttempts quedan en estado FAILED
- Idempotencia: cada worker debe ser re-ejecutable sin efectos duplicados

## Workers (4)

### publish-queue-worker
- **Archivo:** `lib/jobs/publish-queue-worker.ts`
- **Función:** Mueve items `queued` → `ready` cuyo `scheduledAt` ha pasado (o es null)
- **NO hace publicación real.** Solo prepara items para que el usuario los publique manualmente
- **Límite:** 20 items por ejecución

### auto-generate-worker
- **Archivo:** `lib/jobs/auto-generate-worker.ts`
- **Función:** Genera borradores IA automáticamente para productos sin contenido

### daily-report-worker
- **Archivo:** `lib/jobs/daily-report-worker.ts`
- **Función:** Genera reporte diario de actividad. Crea notificación automática al finalizar
- **Métricas:** pedidos, agotados, stock bajo, publicaciones, errores sync

### sync (processSyncQueue)
- **Archivo:** En `lib/store-sync.ts` / `lib/jobs/`
- **Función:** Procesa cola `SyncQueue` — crea/actualiza productos entre Manager ↔ WooCommerce
- **Reintentos:** hasta 3, con backoff exponencial
- **Idempotencia:** Verifica `disfracesMaryCopyId` antes de crear

## Ejecución

**Endpoint:** `POST /api/jobs`
- Body: `{ worker: "publish-queue" | "auto-generate" | "daily-report" | "sync" }`
- Auth: sesión ADMIN o header `X-Cron-Key`
- CATALOG_MANAGER → 403

**GET /api/jobs** — Lista workers disponibles (solo ADMIN).

## Cron jobs del servidor

Configuración en `deploy/cron.d/`. Los cron llaman a `POST /api/jobs` con `X-Cron-Key`.

## Notificaciones automáticas

`lib/notifications.ts` — Helpers fire-and-forget:
- `notifyLowStock(productId, title, stock)` — Stock bajo o agotado
- `notifySyncError(message)` — Error de sincronización
- `createNotification({...})` — Genérica

Integradas en:
- `quick-edit` y `inventory POST` → alerta stock bajo
- `orders POST` → nuevo pedido
- `listings POST` PUBLISHED → publicación confirmada
- `store-sync logSync` → errores de sync
- `daily-report-worker` → resumen diario
