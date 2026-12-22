# AUTONOMOUS_WORKLOG.md
_Registro de trabajo autónomo — Publicador de Ventas_

---

## Estado inicial (2026-12-21)

- Rama: `feat/mobile-api`
- Tests: **464 passed / 32 skipped** (suite verde ✓)
- Tests skipped son de integración real (requieren `RUN_INTEGRATION_TESTS=1`) y cleanup dry-run — intencionales.
- Producción activa en commit `6ccb840c`. Commits `6a7397e`→`4848c95` pendientes de deploy.

---

## CICLO 1 — Auditoría inicial y worklog
**Estado:** ✅ Completado
**Hallazgos:**
- Suite de tests verde (464/464 pasan).
- Rate limiting de `/api/mobile/pair` está en memoria (Map JS) — se resetea en cada redeploy.
- Validación de `season` en mobile-api usa el campo directo de BD pero no normaliza mayúsculas/minúsculas.
- El endpoint `GET /api/mobile/products/[id]` tiene borrador (`hasDraft`, `draft`) pero no está cubierto en test de mobile-api.
- 3 archivos untracked útiles: `deploy/deploy-mobile-api.sh`, scripts/, nginx modificado.

---

## CICLO 2 — Fix `lastSeenAt` en `GET /api/mobile/products/[id]`
**Estado:** ✅ Completado
**Causa raíz:** `authenticateMobile` en `products/[id]/route.ts` no seleccionaba ni actualizaba `lastSeenAt`, a diferencia de `products/route.ts`. Si la APK solo accedía a detalles de producto, el dispositivo aparecía como "nunca visto" en el panel admin.
**Fix:** Agregar `lastSeenAt: true` al select y la misma lógica de actualización condicional (60s intervalo).
**Tests:** 2 nuevos tests (actualiza cuando `lastSeenAt=null`; no actualiza si visto hace <60s).

## CICLO 3 — Fix: búsqueda case-insensitive en `GET /api/products`
**Estado:** ✅ Completado
**Causa raíz:** `products/route.ts` usaba `contains: safeSearch` sin `mode: "insensitive"` → búsqueda case-sensitive en PostgreSQL. Buscar "bruja" no encontraba "Bruja Clásica".
**Fix:** Agregar `mode: "insensitive" as const` a las condiciones `contains` de título y SKU.
**Tests:** 1 nuevo test que verifica que el where incluye `insensitive`.

## CICLOS 4-9 — Auditoría completa
**Estado:** ✅ Completado
**Hallazgos:**
- Quick-add: error de fotos ya se muestra correctamente desde commit `4848c95`.
- Android models: perfectamente alineados con backend. Sin incompatibilidades.
- CatalogViewModel: lógica correcta, no hay bugs. `isPaired` check en init correcto.
- Middleware: política DENY-BY-DEFAULT sólida, allowlists explícitas.
- Código: sin `any` problemáticos. Los `!!` son conversiones legítimas.
- Sidebar: "Cambiar cuenta" y "Cerrar sesión" ambos llaman `signOut` — correcto por diseño.

## CICLO 10 — Suite final y commit
**Estado:** ✅ Completado
**Resultado:** 467 tests pasan (↑3 vs inicio de sesión). Sin regresiones.

---

## ITERACIÓN /loop — 2026-12-21

### Fix: salePrice debe ser < price en PUT /api/products/[id]
**Estado:** ✅ Completado (commit `49dabcb`)
**Causa:** No había validación server-side. Un precio de oferta ≥ precio regular se guardaba silenciosamente.
**Fix:** Validación cross-field usando el `price` vigente (del body o del DB actual).
**Tests:** 5 nuevos (igual, mayor, menor, null, ambos juntos).

### Fix: salePrice=0 mostraba ✓ en checklist del quick-add
**Estado:** ✅ Completado (commit `49dabcb`)
**Causa:** `!salePrice || salePriceNum < priceNum` → `0 < price` = true. Pero `salePrice=0` se ignoraba al guardar.
**Fix:** `!salePrice || (salePriceNum > 0 && salePriceNum < priceNum)` — ahora muestra ⚠️ en lugar de ✓.

### Fix: revocar dispositivo móvil sin confirmación
**Estado:** ✅ Completado (commit `49dabcb`)
**Causa:** `handleRevoke` disparaba la API directamente. Podía ocurrir por toque accidental.
**Fix:** Revocar → diálogo de confirmación; Restaurar → acción inmediata (es benigna).

---

### Fix: salePrice < price en POST /api/products y CSV import
**Estado:** ✅ Completado (commit `44c904f`)
**Causa:** POST products no tenía `superRefine`; rowSchema del CSV import no tenía campo `salePrice` → NaN podía guardarse en BD.
**Fix:** `superRefine` en ambos schemas + `normalizeRow` usa `validated.salePrice/stock`.
**Tests:** 10 nuevos en csv-import.test.ts.

### Refactor: import route usa lib/csv-import
**Estado:** ✅ Completado (commit `80538dd`)
**Causa:** ~60 líneas duplicadas (COLUMN_MAP, findColumn, mapRow, rowSchema) entre route y lib.
**Fix:** Route importa directamente de `@/lib/csv-import`, usa `normalizeRow()`.

### Tests: cobertura POST /api/import
**Estado:** ✅ Completado (commit `95418d9`)
**Causa:** El endpoint de importación CSV no tenía ningún test.
**Fix:** 13 tests nuevos en `__tests__/api-import.test.ts` cubriendo auth, validaciones, upsert, errores.

### Tests: IP rate limit en POST /api/mobile/pair
**Estado:** ✅ Completado (commit `eaa00bf`)
**Causa:** No había test que verificara el límite de 10 intentos por IP. Los tests existentes acumulaban en "unknown" (7/10 — frágil).
**Fix:** Test con IP única (10.0.99.1) que consume MAX_IP_ATTEMPTS y verifica 429 en el intento 11.

### Tests: cobertura PUT y DELETE /api/listings/[id]
**Estado:** ✅ Completado (commit `6d4c901`)
**Causa:** Los endpoints de actualización y eliminación de listings no tenían ningún test.
**Fix:** 7 tests nuevos: auto-confirmedAt/publishedAt, audit log, fbUrl-only, status inválido, DELETE.

---

### Tests: sync-stock PATCH /api/products/[id]/sync-stock
**Estado:** ✅ Completado (commit `5a22062`)
**Causa:** Endpoint máquina-a-máquina crítico (DM→Publicador) sin ningún test.
**Fix:** 14 tests: auth, body inválido, 404, lógica de status (protección admin), idempotencia.

### Tests: GET/DELETE /api/products/[id] y casos faltantes de PUT
**Estado:** ✅ Completado (commit `c3e027e`)
**Causa:** GET y DELETE del endpoint de producto sin tests; PUT sin cubrir SKU-ban, restore, 404.
**Fix:** 9 tests nuevos cubriendo todos los casos.

### Tests: normalizeSeason en product-service
**Estado:** ✅ Completado (commit `e960ca0`)
**Fix:** 7 tests de función pura: capitalización, múltiples palabras, vacío→General, etc.

### Tests: variants, seasons, templates, drafts
**Estado:** ✅ Completado (commit `f632123`)
**Causa:** 7 endpoints sin ninguna cobertura de tests.
**Fix:** 15 tests cubriendo POST/DELETE variants, GET seasons, GET/POST templates, GET/POST drafts.

---

### Refactor: extraer authenticateMobile a lib/mobile-api-auth.ts
**Estado:** ✅ Completado (commit pendiente)
**Causa:** `authenticateMobile` estaba copiada verbatim en 5 archivos de rutas móviles.
**Fix:** Nuevo `lib/mobile-api-auth.ts` con `authenticateMobileDevice()`. Las 5 rutas importan desde ahí.

### Tests: lookup endpoints móviles (categories, statuses, seasons)
**Estado:** ✅ Completado (commit pendiente)
**Fix:** 11 tests en `api-mobile-lookup.test.ts`: auth 401, arrays vacíos, orden, filtros, consultas DB.

### Tests: admin/mobile (pair-code, devices, DELETE)
**Estado:** ✅ Completado (commit pendiente)
**Fix:** 10 tests en `api-admin-mobile.test.ts`: código 8 dígitos, nombre por defecto, orden operaciones, 401/403.

### Tests: sync/status GET/POST
**Estado:** ✅ Completado (commit pendiente)
**Fix:** 6 tests en `api-sync-status.test.ts`: conteos, lista reciente, processSyncQueue, 401/403.

### Tests: groups/[id], listings/[id]/share, admin/storage-cleanup, reconcile
**Estado:** ✅ Completado (commit pendiente)
**Fix:** 13 tests en `api-remaining-routes.test.ts` cubriendo los últimos endpoints sin tests.

---

### Refactor: mobile/images/[id] usa authenticateMobileDevice + 8 tests nuevos
**Estado:** ✅ Completado
**Fix:** Último endpoint móvil con autenticación inline; refactorizado como los demás.
**Tests:** 401, 404 (no encontrado/sin key), spaces→redirect, local jpg/png, gif→404, driver error.

### Tests: processSyncQueue (6 tests nuevos)
**Estado:** ✅ Completado
**Causa:** `processSyncQueue` sin cobertura pese a ser crítica para la cola DM↔Publicador.
**Fix:** Cubrir: sin config, cola vacía, create exitoso, idempotencia dmId, backoff intento 2, FAILED intento 3.

### Tests: 401 faltantes en groups, generate, quick-add, products, images, misc-routes, listings (19 tests)
**Estado:** ✅ Completado
**Causa:** Múltiples archivos usaban `mockApiAuth` pero nunca llamaban `mockUnauthenticated`.
**Fix:** Agregar beforeEach con `mockAuthenticatedSession()` + test 401 en cada describe afectado.

---

## Métricas de tests
| Punto | Tests pasando |
|-------|---------------|
| Inicio sesión | 464 |
| Después de CICLO 10 | 467 |
| Tras /loop iteración 1 | 472 |
| Tras /loop iteración 2 | 498 |
| Tras /loop iteración 3 | 543 |
| Tras /loop iteración 4 | 583 |
| Tras /loop iteración 5 | 605 |
| Tras /loop iteración 6 | 614 |
| Tras /loop iteración 7 | 618 |
| Tras /loop iteración 8 | 627 |
| Tras /loop iteración 9 | 635 |
| Tras /loop iteración 10 | 641 |
| Tras /loop iteración 11 (actual) | **649** |

---

## ITERACIÓN /loop — 2026-12-21 (iteración 7)

### Tests: 4 filtros de season/category/status en GET /api/mobile/products
**Estado:** ✅ Completado (commit `525d7fc`)
**Causa:** Los filtros estaban implementados en la ruta móvil pero sin ningún test que verificara que los parámetros llegaban al WHERE de Prisma.
**Fix:** 4 tests en `mobile-api.test.ts`; técnica correcta: `mockDb.product.findMany.mock.calls[0][0].where` (no `$transaction`).

### Fix: editor web usaba PATCH en lugar de PUT al guardar borrador
**Estado:** ✅ Completado (commit `cfaf643`)
**Causa:** `app/editor/producto/[id]/page.tsx` llamaba `PATCH /api/products/${id}` al guardar, pero el handler solo tiene GET/PUT/DELETE. El middleware bloquea PATCH para CATALOG_MANAGER. Guardado de borradores fallaba silenciosamente con 405/403.
**Fix:** Cambiar `method: "PATCH"` → `method: "PUT"`. El `updateSchema` de PUT acepta campos parciales (todos son opcionales), por lo que title+description se actualizan correctamente.

### Tests: 8 tests para POST /api/showcase/images
**Estado:** ✅ Completado (commit `33f2ef9`)
**Causa:** Ruta de subida de imágenes TV completamente sin cobertura.
**Fix:** `api-showcase-images.test.ts` — 401, 400 sin archivos, 400 PHP, 201 JPEG/PNG, lote múltiple, compensación tras fallo storage.

### Fix: showcase slides rechazaba URLs relativas del storage local
**Estado:** ✅ Completado (commit `0527ab5`)
**Causa:** `createSlideSchema` usaba `z.string().url()` para imageUrl. El driver local devuelve `/uploads/tv/foto.jpg` (URL relativa) cuando `UPLOAD_BASE_URL` no está configurada → error 400 en creación de slides en staging/dev.
**Fix:** `z.string().min(1)` — la URL la provee el propio servidor; no requiere validación de esquema http/https.
**Tests:** 627 → 1 test de regresión agregado al suite de showcase-slides.

---

### Fix: NaN en page/limit de GET /api/mobile/products
**Estado:** ✅ Completado (commit `dd585dd`)
**Causa:** `Math.max(1, NaN) = NaN` → `skip=NaN` → error 500 de Prisma en lugar de usar el default.
**Fix:** `isNaN` guard con fallback: `page=abc` usa page=1, `limit=xyz` usa DEFAULT_PAGE_SIZE.
**Tests:** Test de regresión: `?page=abc&limit=xyz → 200` con valores por defecto.

### Fix: NaN en safetyMinutes de GET /api/admin/storage-cleanup/reconcile
**Estado:** ✅ Completado (commit `344cfc8`)
**Causa:** Con `safetyPeriodMs=NaN`, `ageMs < NaN` siempre es false → todos los archivos se marcarían `safeToDelete:true` en el informe de auditoría.
**Fix:** `isNaN` guard con fallback al DEFAULT_SAFETY_PERIOD_MS del módulo.

---

## ITERACIÓN /loop — 2026-12-21 (iteración 10)

### Fix: campo season faltante en GET /api/mobile/products/[id]
**Estado:** ✅ Completado (commit `0dc99a7`)
**Causa:** El endpoint de lista móvil incluía `season` pero el detalle (`/[id]`) lo omitía. La APK no podía mostrar temporada en la vista de detalle.
**Fix:** Agregar `season: true` al select y `season: product.season` a la respuesta JSON.
**Tests:** 1 test nuevo verificando que `data.season === "Halloween"`.

### Feat: agregar columna season al importador CSV
**Estado:** ✅ Completado (commit `cb0f4b5`, `c9138dc`)
**Causa:** `lib/csv-import.ts` no tenía la columna `season`/`temporada` en COLUMN_MAP ni en `normalizeRow`. Los productos importados via CSV siempre quedaban con season="General".
**Fix:** Agregar `season: ["season", "temporada", "Temporada"]` a COLUMN_MAP + `season: normalizeSeason(...)` en normalizeRow.
**Tests:** 3 tests nuevos en csv-import.test.ts + 1 en api-import.test.ts.

### Feat: agregar columna Temporada al CSV exportado (GET /api/listings?format=csv)
**Estado:** ✅ Completado (commit `cb30ecb`)
**Causa:** El CSV de inventario no incluía la temporada del producto.
**Fix:** Agregar "Temporada" a headers y `l.product.season` a las filas del CSV.
**Tests:** Actualizado test existente para verificar columna y valor.

### Feat: filtrar por temporada server-side en GET /api/products
**Estado:** ✅ Completado (commit `bf9870d`)
**Causa:** El catalog page filtraba por season en el cliente sin re-fetch (no estaba en fetchProducts deps). Con catálogos grandes, cargaba todos los productos innecesariamente.
**Fix:** `GET /api/products?season=X` con `mode: "insensitive"` + catalog page pasa el parámetro.
**Tests:** 1 test nuevo verificando insensitive en where.

---

## ITERACIÓN /loop — 2026-12-21 (iteración 11)

### Fix: dropdown de temporadas colapsa al filtrar en el catálogo
**Estado:** ✅ Completado (commit `520ccc6`)
**Causa:** `availableSeasons` se derivaba de `products` (resultados filtrados). Al seleccionar temporada "Halloween", los productos se filtraban y el dropdown solo mostraba "Halloween". El usuario no podía cambiar a otra temporada sin limpiar el filtro.
**Fix:** Cargar seasons desde `/api/seasons` en mount (independiente de filtros activos).

### Feat: nuevo endpoint GET /api/categories + fix dropdown catálogo
**Estado:** ✅ Completado (commit `520ccc6`, `334587b`)
**Causa:** Mismo bug para categorías — el dropdown colapsaba al seleccionar una.
**Fix:** Nuevo `GET /api/categories` (mismo patrón que `/api/seasons`). Catalog page, catalog/[id] y quick-add usan availableCategories desde el endpoint.
**Allowlist:** `/api/categories` agregado a CATALOG_MANAGER_ROUTES en middleware.
**Tests:** 4 tests en api-misc-routes.test.ts + 4 tests en middleware-catalog-manager.test.ts.

### Fix: categorías externas (via CSV) no aparecían en dropdowns de edición
**Estado:** ✅ Completado (commits `4cf9abf`, `61d0744`)
**Causa:** `catalog/[id]/page.tsx` y `quick-add/page.tsx` usaban `CATEGORIES` hardcodeado (array estático). Productos con categorías importadas via CSV (ej. "Ropa") no aparecían como opción al editar.
**Fix:** Cargar `/api/categories`, filtrar las no-estándar (extra), agregar al Select. Mismo patrón que `extraSeasons`.

### Feat: agregar campo season al formulario de nuevo producto
**Estado:** ✅ Completado (commit `50cc4b8`)
**Causa:** `catalog/new/page.tsx` no tenía campo season — los productos nuevos siempre se creaban con season="" → normalizados a "General" aunque el título dijera "Halloween".
**Fix:** Agregar Select de temporada al formulario, cargando opciones desde `/api/seasons` en mount.

### Feat: filtrar por temporada server-side en GET /api/listings + UI inventario
**Estado:** ✅ Completado (commits `fce4c60`, `048e144`)
**Causa:** El endpoint de inventario no tenía filtro de temporada; la UI tampoco lo ofrecía.
**Fix:** `GET /api/listings?season=X` con mode insensitive + Select en la página de inventario + temporada incluida en la URL de exportación CSV.
**Tests:** 2 tests nuevos en api-listings.test.ts (filtro where insensitive, CSV incluye columna).

| Punto | Tests pasando |
|-------|---------------|
| Tras /loop iteración 12 (actual) | **653** |

---

## ITERACIÓN /loop — 2026-12-21 (iteración 13)

### Fix: 404 limpio en rutas que llamaban .delete() sin verificar existencia
**Estado:** ✅ Completado (commit `8ed87e6`)
**Causa:** 5 handlers hacían `db.X.delete()` directamente — si el registro no existía, Prisma lanzaba P2025 y la respuesta era 500.
**Fix:**
- `listings/[id]` PUT: null-check en findUnique existente → 404
- `listings/[id]` DELETE: `deleteMany` → 404 si count=0
- `admin/mobile/devices/[id]` PATCH: try/catch faltante → 404 en error
- `admin/mobile/devices/[id]` DELETE: `deleteMany` → 404 si count=0
- `products/[id]/variants` DELETE: `deleteMany` → 404 si count=0
**Tests:** 6 nuevos + actualización de 3 tests existentes para usar deleteMany.

| Punto | Tests pasando |
|-------|---------------|
| Tras /loop iteración 13 (actual) | **659** |

---

## ITERACIÓN /loop — 2026-12-21 (iteración 14)

### Fix: filtro de categoría case-insensitive en GET /api/products
**Estado:** ✅ Completado (commit `35ec5e5`)
**Causa:** Web API usaba exact match para `category`; API móvil usaba `mode: "insensitive"`. Productos CSV con casing diferente no aparecían al filtrar.
**Tests:** 1 test nuevo.

### Test: slides de producto y URL proxy en display/playlist
**Estado:** ✅ Completado (commit `8bcfc28`)
**Causa:** No había ningún test que verificara que las URLs de slides se sirven a través del proxy autenticado (`/api/display/assets/...?v=...`) en lugar de exponer `/uploads/` directamente. Tampoco había cobertura para slides tipo "product".
**Tests:** 3 tests nuevos (proxy URL para image slide, proxy URL para product slide, product sin imagen → null).

### Fix: promover siguiente imagen a portada al eliminar la actual
**Estado:** ✅ Completado (commit `c0fb636`)
**Causa:** Al eliminar `isCover=true`, ninguna imagen se promovía automáticamente → el catálogo mostraba ícono placeholder en lugar de la siguiente foto.
**Fix:** `findFirst` para encontrar la siguiente imagen por order; update incluido en la misma transacción atómica.
**Tests:** 3 tests nuevos (promueve, sin más imágenes → no update, no-portada → no consulta).

| Punto | Tests pasando |
|-------|---------------|
| Tras /loop iteración 14 (actual) | **666** |

---

## Pendientes identificados (carry-over)

| Prioridad | Tarea | Estado |
|-----------|-------|--------|
| P1 | Deploy commits `6a7397e`→`f632123` a producción | Pendiente (requiere usuario) |
| P3 | Rate limiting mobile pair en BD (actualmente en memoria) | Requiere migración |
| P3 | Mover archivos untracked útiles al repo (`deploy-mobile-api.sh`, etc.) | Pendiente |
| P3 | `condition` en quickProductSchema no se persiste (falta migración) | Requiere migración |
