# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-30
- **Branch:** `main`
- **Último commit:** `d1dda72` (Transactional Outbox validado)
- **Tests:** 1067 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` — release `20261230-outbox-4784a0d`
- **Sesión:** 25 commits, 57 archivos, +2808/-227 líneas, 8 deploys a producción

## Resumen de la sesión (28-30 Diciembre 2026)

### 1. Adaptación responsive completa
**Commits:** `d22c62a`, `e12e0f4` (26 archivos)
- Mobile-nav rediseñado: 4 items + menú "Más" desplegable con grid 3×6
- Dialog base: márgenes móviles, max-height, rounded
- Card/Table: padding responsive `p-4 sm:p-6`
- Grids responsive en 6+ páginas, tablas con columnas ocultas en mobile
- Search inputs flexibles, page-header con flex-wrap
- viewportFit cover, safe-bottom CSS utility
- Verificado en 375×812: 0px overflow horizontal en todas las páginas
- Sin regresiones en desktop (verificado)

### 2. Fix imágenes dashboard
**Commit:** `555fb47`
- `<img>` → `<Image>` de next/image para proxear URLs de www.disfracesmary.com

### 3. ML Labels — Sync automático + Impresión
**Commits:** `a1f0d7e`, `88d6488`, `0c00388`, `fd629a1`, `5b97179`, `a53a8d7`
- Fix middleware: `/api/jobs` bypasea NextAuth con `X-Job-Key`
- `JOB_SECRET_KEY` configurada en producción
- Cron ML sync cada 10 min instalado
- `autoPrint=true` habilitado en 4 cuentas ML
- Botón "Imprimir etiquetas" con checkboxes de selección + PDF combinado (`pdf-lib`)
- Agente local Windows: layout 2-por-hoja Carta (escala 1.17x, offset -100pts)
- SumatraPDF con noscale,monochrome → Brother DCP-T730DW (Wi-Fi)
- Servicio Windows NT instalado: `ML Labels Print Agent` (Automatic)
- Calibrado con 8 pruebas físicas de impresión
- Idempotencia: claim atómico, guard de duplicados, retry exponencial

### 4. Auditoría de estabilidad
**Commit:** `b23358a`
- Fix print jobs duplicados: `findFirst` antes de `create`
- Claim atómico: `updateMany+condición` elimina race condition
- Guard doble "printed": 409 si ya impreso
- Limpieza disco: 38 releases eliminados (100% → 60%)

### 5. Módulo de usuarios
**Commit:** `605ca0d`
- Schema: campos status, lastLoginAt, mustChangePassword, sessionInvalidatedAt en User
- Modelos UserAuditLog y PasswordResetToken
- API: GET/POST /api/admin/users, GET/PATCH /api/admin/users/[id]
- UI: /admin/users con tabla, filtros, búsqueda, stats, diálogos CRUD
- Reset password temporal (mostrada una vez), revocar sesiones, protección último admin
- Login verifica status=active, registra lastLoginAt
- 9 tests nuevos
- Migración `add_user_admin_module` aplicada en producción

### 6. Catálogo — Categorías/Condiciones dinámicas
**Commit:** `d665447`
- Botones "+" junto a Categoría y Condición en quick-add
- Modal para agregar valores nuevos con validación de duplicados
- Endpoint GET /api/conditions para descubrimiento dinámico
- Sin migración (strings libres en Product)

### 7. Sincronización bidireccional Manager ↔ Tienda
**Commits:** `da13e33`, `8e75de6`
- Causa raíz: quick-add usaba sistema legacy no configurado
- Unificado a `store-sync.ts` (STORE_URL + JWT)
- Crear producto → pushToStore() inmediato
- Editar producto → pushToStore() en PUT
- Eliminar producto → desactivar en tienda
- Cron bidireccional: pull + push cada 15 min
- Chamarra felpa negra vinculada (storeId: 7)
- 7 productos sincronizados entre ambos sistemas

### 8. Transactional Outbox
**Commits:** `82fc025`, `8fe3752`, `4784a0d`
- Modelo SyncEvent: productVersion, lockedAt/lockedBy, source, originEventId
- Campo syncVersion en Product
- Fire-and-forget reemplazado por eventos transaccionales ($transaction)
- processSyncEvents() con lock atómico, timeout 5 min, backoff exponencial
- Versiones obsoletas → superseded (solo la más reciente se procesa)
- Hooks en: PUT, DELETE, images POST/DELETE, variants POST/DELETE, creación
- Panel /admin/sync-monitor con stats, eventos, reintentos
- Migración `add_sync_events_outbox` aplicada en producción

**Validación en producción (6 escenarios):**

| Escenario | Resultado |
|-----------|-----------|
| Tienda no disponible → retry con backoff | ✅ |
| Evento interrumpido → lock recovery | ✅ |
| Eliminar → desactivar en tienda | ✅ |
| Restaurar → reactivar en tienda | ✅ |
| Crear desde tienda → importar (pull) | ✅ |
| Concurrencia (2 workers) → lock atómico | ✅ |
| Versionado (3 cambios rápidos) → superseded | ✅ |

### Deploys a producción (8)

| # | Release | Contenido |
|---|---------|-----------|
| 1 | `20261229-responsive-9d71242d` | Responsive completo |
| 2 | `20261229-imgfix-555fb475` | Dashboard thumbnails |
| 3 | `20261229-jobs-a1f0d7e` | Middleware + botón imprimir |
| 4 | `20261229-checkbox-0c00388` | Checkboxes selección |
| 5 | `20261229-idempotency-a8891fa` | Fix idempotencia print jobs |
| 6 | `20261230-users-catalog-8db6b5f` | Usuarios + categorías dinámicas |
| 7 | `20261230-bidirectional-8e75de6` | Sync bidireccional |
| 8 | `20261230-outbox-4784a0d` | Transactional Outbox |

### Migraciones aplicadas en producción (2)
1. `add_user_admin_module` — User status/audit, UserAuditLog, PasswordResetToken
2. `add_sync_events_outbox` — SyncEvent, Product.syncVersion

### Crons activos en producción (3)
- `/etc/cron.d/publicador-cleanup` — Limpieza storage cada 1h
- `/etc/cron.d/publicador-ml-sync` — ML Labels cada 10 min
- `/etc/cron.d/publicador-store-sync` — Bidireccional pull+push cada 15 min

### Servicios Windows activos (1)
- `ML Labels Print Agent` — Running, Automatic, polling 30s, Brother DCP-T730DW

## Pendientes (no bloqueantes)

- Error recurrente: shipment 48937889771 `NOT_PRINTABLE_STATUS` (cosmético)
- Imágenes de 4 productos con URLs huérfanas (funcionales via proxy next/image)
- Test completo Tienda→Manager requiere crear producto desde panel admin tienda

## Para retomar

```bash
cd marketplace-manager/apps/web
git status
pnpm test                           # 1067+ tests
npx tsc --noEmit --pretty false     # 0 errores
```

## Recomendación estratégica

Establecer esta versión como **referencia estable** del Manager. Los sistemas críticos están validados: responsive, ML Labels con impresión automática, sincronización bidireccional con Transactional Outbox, y administración de usuarios. No agregar funcionalidades hasta estabilizar el uso cotidiano.
