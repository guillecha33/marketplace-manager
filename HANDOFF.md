# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-30
- **Branch:** `main`
- **Último commit:** `4784a0d` (Transactional Outbox E1-E6)
- **Tests:** 1067 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` — release `20261230-outbox-4784a0d`

## Auditoría final de estabilidad (2026-12-29)

### Transactional Outbox — VALIDADO (2026-12-30)

| Escenario | Método | Resultado |
|-----------|--------|-----------|
| Tienda no disponible (storeId=99999) | Push falla → pending con retry | ✅ attempts=1, lastError registrado, nextRetryAt programado |
| Evento interrumpido (lockedAt vencido) | processing 10 min → liberado → reprocesado | ✅ Liberado y procesado exitosamente |
| Eliminar producto → desactivar en tienda | Soft delete + SyncEvent deactivate atómico | ✅ Procesado → done |
| Restaurar producto → reactivar en tienda | Restaurar + SyncEvent push | ✅ Procesado → done, producto ACTIVE con storeId=5 |
| Crear desde tienda → importar a Manager | Pull periódico (cron 15min) | ✅ Verificado: 7 skipped (ya vinculados). Requiere panel admin tienda para test completo |
| Concurrencia (2 workers simultáneos) | 2 curl en paralelo, 1 evento | ✅ Worker 1: procesó. Worker 2: 0 procesados. Lock atómico funciona |
| Versionado (3 cambios rápidos) | v2,v3 superseded, solo v4 procesada | ✅ Verificado en auditoría anterior |

Datos de prueba creados y limpiados: 5 eventos test-* eliminados, syncVersions reseteados.

### Verificado (auditoría estabilidad 2026-12-29)
- Producción ejecuta release `20261230-outbox-4784a0d`, PM2 online, HTTP 200
- Disco 60% (14GB/24GB) — saludable tras limpieza de 38 releases
- 4 cuentas ML conectadas, `autoDownload=true`, `autoPrint=true`, último sync 21:50
- Cron ML sync activo cada 10 min (`/etc/cron.d/publicador-ml-sync`)
- 9 etiquetas descargadas (9/9 con PDF), 17 print jobs completados
- Agente local `Brother DCP-T730DW (Local)` online, impresora ready
- Servicio Windows `ML Labels Print Agent` — Running, StartType: Automatic
- Responsive sin regresiones en desktop (dialog, card, table, page-header verificados)
- Responsive verificado en mobile 375x812: 0px overflow en todas las páginas
- TypeScript 0 errores, 1058 tests pasan

### Corregido en auditoría
- `b23358a`: Print job duplicados prevenidos con `findFirst` antes de `create`
- `b23358a`: Claim atómico con `updateMany+condición` (elimina race condition entre agentes)
- `b23358a`: Guard contra doble marcado de "printed" (409 si ya impreso)

### Pendiente (no bloqueante)
- Error recurrente en logs: shipment 48937889771 (MARIA) `NOT_PRINTABLE_STATUS` cada 10 min — no afecta operación pero genera ruido
- Memoria del servidor ajustada (314 MB available de 961 MB total)
- Imágenes de 4 productos con URLs huérfanas a `www.disfracesmary.com` (proxeadas por next/image, archivos originales perdidos)
- Fix idempotencia (`b23358a`) desplegado en `20261229-idempotency-a8891fa` ✅

## Sincronización bidireccional — OPERATIVA (2026-12-30)

### Transactional Outbox — desplegado y verificado (2026-12-30)
Release `20261230-outbox-4784a0d`, migración `add_sync_events_outbox`.

**Modelo SyncEvent:** productVersion, lockedAt/lockedBy, source, originEventId.
Campo syncVersion en Product para versionado de cambios.

**Pruebas reales en producción:**
- Modificación de precio → SyncEvent pending → procesado → done ✅
- 3 cambios rápidos → v2,v3 superseded, solo v4 procesada ✅
- processSyncEvents() integrado en cron store-sync ✅
- Panel /admin/sync-monitor operativo ✅

**Hooks de sync instalados en:**
- PUT /api/products/[id] → enqueueSync("push")
- DELETE soft → SyncEvent("deactivate") atómico en $transaction
- DELETE hard → SyncEvent("deactivate") + push inmediato + fallback
- POST /api/products/[id]/images → enqueueSync("push")
- DELETE /api/products/[id]/images → enqueueSync("push")
- POST /api/products/[id]/variants → enqueueSync("push")
- DELETE /api/products/[id]/variants → enqueueSync("push")
- Creación (product-service) → push inmediato + enqueueSync como respaldo

### Causa raíz original resuelta
Quick-add usaba sistema legacy (`DISFRACES_MARY_API_URL`) no configurado en producción.
Unificado a `store-sync.ts` que usa `STORE_URL` + `JWT` (ya configurados).

### Flujo automático activo
- **Crear producto** (Manager→Tienda): `pushToStore()` automático en quick-add
- **Editar producto** (Manager→Tienda): `pushToStore()` fire-and-forget en PUT
- **Eliminar producto** (Manager→Tienda): desactiva en tienda en DELETE
- **Crear/Modificar** (Tienda→Manager): `pullFromStore()` cron cada 15 min
- **Push sin vincular**: `pushAllUnsynced()` cron cada 15 min

### Crons
- `/etc/cron.d/publicador-store-sync` — Pull + Push cada 15 min

### Verificación en producción
- Pull: 1 creado, 3 actualizados, 3 skipped, 0 errores
- Chamarra felpa negra: `disfracesMaryCopyId = 7`, status ACTIVE
- Sin ciclos: push solo para `dmId=null`, pull vincula por storeId

### Commits: `da13e33`, `8e75de6`

## Módulo de usuarios — OPERATIVO (2026-12-30)
- Commit `605ca0d`: Schema (User status/lastLoginAt/mustChangePassword), APIs CRUD, UI completa
- Migración `add_user_admin_module` aplicada en producción
- 9 tests nuevos, página `/admin/users` con tabla, filtros, stats, diálogos

## Catálogo Quick Add — Categorías/Condiciones dinámicas (2026-12-30)
- Commit `d665447`: Botones "+" para crear categorías y condiciones desde el formulario
- Endpoint `/api/conditions` para descubrimiento dinámico
- Sin migración (strings libres en Product)

## Adaptación responsive — COMPLETADA

### Commits: `d22c62a`, `e12e0f4`
- Mobile-nav: 4 items + menú "Más" desplegable
- Dialog/Card/Table: padding responsive
- Grids responsive en 6+ páginas
- Tablas: columnas ocultas en mobile
- Search inputs flexibles, page-header con flex-wrap
- viewportFit cover, safe-bottom CSS utility

## ML Labels — OPERATIVO

### Infraestructura
- Cron sync cada 10 min con `JOB_SECRET_KEY`
- Middleware: `/api/jobs` bypasea NextAuth cuando trae `X-Job-Key`
- Endpoint `GET /api/ml-labels/print` combina PDFs con `pdf-lib`
- UI: checkboxes de selección + botón "Imprimir etiquetas"

### Agente local Windows
- Polling 30s, layout PDF 2-por-hoja Carta (escala 1.17x, offset -100pts)
- SumatraPDF con noscale,monochrome → Brother DCP-T730DW (Wi-Fi)
- Servicio NT automático: `ML Labels Print Agent`
- Idempotencia: claim atómico, guard de duplicados, retry exponencial (3 intentos max)

### Cuentas ML (4/4)
| Slot | Nombre | autoDownload | autoPrint |
|------|--------|-------------|-----------|
| 1 | ML 1 (Chrome) Luis | ✅ | ✅ |
| 2 | ML 2 (Firefox) Lidia | ✅ | ✅ |
| 3 | ML 3 (Brave) Patricio | ✅ | ✅ |
| 4 | ML 4 (Chrome) MARIA | ✅ | ✅ |

## Para retomar

```bash
cd marketplace-manager/apps/web
git status
pnpm test                           # 1058+ tests
npx tsc --noEmit --pretty false     # 0 errores
```

## Recomendación estratégica

Establecer esta versión como **referencia estable** del Manager antes de iniciar nuevos desarrollos (ERP Casa). No agregar funcionalidades temporalmente.
