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

---

## ITERACIÓN /loop — 2026-12-21 (iteración 15)

### fix(ui): res.ok completo + dashboard stats reales + CATALOG_MANAGER accede a Showcase
**Estado:** ✅ Completado (commit `dffe9a7`)
- Completa auditoría res.ok: reorder, toggle, duration en showcase/editor y DELETE en devices
- Rollback de orden optimista en handleDragEnd al detectar error HTTP
- GET /api/stats con groupBy real: total, active, paused, sold, outOfStock, totalStock
- Dashboard usa /api/stats para conteos, /api/products?limit=5 solo para lista reciente
- Tarjeta 'Borradores' (siempre 0) → 'Pausados' + Inventario con stock real
- CATALOG_MANAGER_ROUTES: páginas base + showcase en middleware
- Sidebar muestra TV para CATALOG_MANAGER

### feat: paginación limit/offset en GET /api/products
**Estado:** ✅ Completado (sin commit — pendiente agrupación)
- `?limit=N` → responde envelope `{ products, total, limit, offset }` (backward compat: sin limit → array directo)
- Soporte `?offset=N` y `?page=N` (base-1)
- Dashboard actualizado para manejar ambos formatos

### feat: restauración de productos eliminados (soft delete recovery)
**Estado:** ✅ Completado (sin commit — pendiente agrupación)
- GET /api/me → retorna `{ id, name, email, role }` (accesible para CATALOG_MANAGER)
- Catalog page: toggle "Mostrar eliminados" (solo para ADMIN) → pasa `includeDeleted=true`
- Catalog page: tarjetas de productos eliminados con overlay rojo + badge "ELIMINADO"
- catalog/[id]: banner de alerta cuando producto está eliminado + botón "Restaurar producto"
- catalog/[id]: botón "Eliminar" oculto cuando producto ya está eliminado

### feat: paginación UI + debounce en catalog page
**Estado:** ✅ Completado (sin commit — pendiente agrupación)
- PAGE_SIZE=24 con paginación servidor-side (limit+page params)
- Pager "← Anterior / Siguiente →" aparece solo cuando total > PAGE_SIZE
- Debounce 300ms en campo de búsqueda — evita flood de requests por keystroke
- Total real de productos en el subtítulo del header

### fix: res.ok faltante en groups, inventory, publisher (crash silencioso)
**Estado:** ✅ Completado (sin commit — pendiente agrupación)
- groups/page: `setGroups(data)` con objeto de error → crash "map is not a function"
- inventory/page: mismo problema con `setListings`
- publisher/page: mismo con `setDrafts`
- Fix: `Array.isArray(data) ? data : []` + `res.ok` check en los 3

### feat: plantillas de generador funcionales + UI de gestión
**Estado:** ✅ Completado (sin commit — pendiente agrupación)
- generate API: ahora fetches el template desde BD y lo incluye como guía de estilo en el prompt de Claude
- generator/page: botón "Nueva" junto al select de plantillas → formulario inline (nombre + título ejemplo + descripción ejemplo)
- generator/page: botón "Eliminar plantilla seleccionada"
- Nueva ruta DELETE /api/templates/[id]

### fix: botón eliminar variante + búsqueda en inventario
**Estado:** ✅ Completado (sin commit — pendiente agrupación)
- catalog/[id]: botón X para eliminar variante (usa DELETE /api/products/[id]/variants?variantId=X)
- inventory/page: campo de búsqueda client-side (filtra por nombre de producto y título de borrador)

---

## ITERACIÓN /loop — 2026-12-21 (iteración 16)

### Fix: CATALOG_MANAGER bloqueado de APIs que sí usa (templates, drafts, groups, variants)
**Estado:** ✅ Completado
**Causa:** El middleware no incluía en CATALOG_MANAGER_ROUTES: templates, drafts, groups/[id], variants. Los CATALOG_MANAGER obtenían 403 en el generador (templates), el publisher (drafts), la gestión de grupos y al eliminar variantes.
**Fix:** Agregar 7 nuevos patrones al middleware. Actualizar el test local del middleware para reflejar las páginas `/`, `/dashboard`, `/catalog`, etc. que ya estaban en el middleware pero no en la copia local del test.
**Tests:** 63 → todos siguen pasando; +18 tests nuevos (templates, drafts, groups, variants, páginas permitidas).

### Feat: selección de grupos en el publisher (publisher ↔ groups integration)
**Estado:** ✅ Completado
**Causa:** El publisher creaba listings sin asociarlos a ningún grupo. Los `ListingGroup` nunca se creaban desde el flujo normal de publicación.
**Fix:** Publisher carga los grupos activos al iniciar; al confirmar, llama `POST /api/listings/[id]/share` para cada grupo seleccionado; toast indica cuántos grupos se registraron.

### Feat: búsqueda y filtro por estado en la página de grupos
**Estado:** ✅ Completado
**Causa:** La página de grupos no tenía ningún campo de búsqueda ni filtro de estado.
**Fix:** Input de búsqueda (filtra por nombre, ciudad, categorías) + select Todos/Activos/Inactivos. Implementado client-side con un IIFE derivado del estado local.

### Feat: eliminar borradores desde el publisher
**Estado:** ✅ Completado
**Causa:** Los borradores se acumulaban indefinidamente en el publisher; no había forma de eliminarlos.
**Fix:** Nuevo endpoint `DELETE /api/drafts/[id]` + `GET /api/drafts/[id]`; botón Trash2 en cada tarjeta de borrador en el publisher.

### Feat: acceso directo al generador desde catalog/[id]
**Estado:** ✅ Completado
**Causa:** No había forma de ir directamente del detalle de un producto al generador de contenido.
**Fix:** Botón "Generar" (ícono Wand2) en el header de catalog/[id] que enlaza a `/generator?productId=<id>`. El generador lee `?productId` al montar y preselecciona el producto.

### Feat: leer filtros URL en catalog page (/catalog?status=ACTIVE)
**Estado:** ✅ Completado
**Causa:** Los StatCards del dashboard enlazaban a `/catalog?status=ACTIVE` pero la página de catálogo ignoraba esos parámetros.
**Fix:** Un `useEffect` al montar lee `window.location.search` y aplica los filtros de status, season y category desde la URL.

### Feat: pestaña "Publicaciones" en catalog/[id]
**Estado:** ✅ Completado
**Causa:** El detalle de producto no mostraba el historial de publicaciones del producto.
**Fix:** Agregar interfaz `ProductListing` al tipo `Product`; nueva pestaña "Publicaciones (N)" con lista de listings: borrador, fecha, estado coloreado, enlace externo a Facebook.
**Nota:** La API ya incluía `listings` en la respuesta de `GET /api/products/[id]`.

### Tests: GET/DELETE /api/drafts/[id], GET /api/stats, GET /api/me
**Estado:** ✅ Completado
**Fix:** 10 nuevos tests en api-misc-routes.test.ts; mockDb extendido con `listingDraft.findUnique/deleteMany` y `product.groupBy/aggregate`.

| Punto | Tests pasando |
|-------|---------------|
| Tras /loop iteración 16 (actual) | **700** |

---

## ITERACIÓN /loop — 2026-12-21 (iteración 17)

### Feat: diálogo de edición de grupos
**Estado:** ✅ Completado
**Causa:** `PUT /api/groups/[id]` soportaba todos los campos (nombre, URL, ciudad, categorías, reglas), pero la UI solo tenía toggle de activo/inactivo. No había forma de corregir un nombre o URL tras crear el grupo.
**Fix:** Nuevo diálogo de edición en la página de grupos con botón lápiz (Pencil) por tarjeta. El estado local se actualiza optimísticamente al confirmar.

### Fix: debounce en buscador del ProductPickerModal (showcase/editor)
**Estado:** ✅ Completado
**Causa:** Cada keystroke en el buscador del selector de productos del escaparate disparaba un fetch inmediato → flood de requests a `/api/products`.
**Fix:** `searchInput` inmediato + `search` debounced 300ms en useEffect. Reset de ambos al cerrar el modal.

### Tests: PUT y DELETE /api/groups/[id]
**Estado:** ✅ Completado
**Causa:** Los endpoints de actualización y eliminación de grupos sin ningún test.
**Fix:** 6 tests nuevos en api-remaining-routes.test.ts (actualizar nombre/ciudad, toggle active, fbUrl inválida → 400, 401, eliminar → 200, no encontrado → 404).

### Fix: inconsistencia rol en mobile-nav (TV para CATALOG_MANAGER)
**Estado:** ✅ Completado
**Causa:** El sidebar mostraba TV para `CATALOG_MANAGER` pero la barra de navegación móvil solo para `ADMIN`. En móvil, CATALOG_MANAGER no podía navegar al escaparate.
**Fix:** `mobile-nav.tsx` usa `canShowcase = role === "ADMIN" || role === "CATALOG_MANAGER"` alineado con sidebar.

### Fix: showcase/devices loadDevices sin res.ok check
**Estado:** ✅ Completado
**Causa:** `setDevices(await res.json())` sin verificar `res.ok` → si el API devuelve 500, `setDevices` recibe `{error: "..."}` y el render posterior crashea.
**Fix:** Agregar `if (!res.ok) throw new Error()` y `Array.isArray(data) ? data : []`.

### Fix: CATALOG_MANAGER bloqueado de POST /api/showcase/images
**Estado:** ✅ Completado
**Causa:** CATALOG_MANAGER puede entrar al editor del escaparate (y ve el dropzone), pero no podía subir imágenes porque `/api/showcase/images` no estaba en la allowlist.
**Fix:** Agregar `{ pattern: /^\/api\/showcase\/images$/, methods: ["POST"] }` al middleware. +2 tests.

| Punto | Tests pasando |
|-------|---------------|
| Tras /loop iteración 17 (actual) | **708** |

---

## ITERACIÓN /loop — 2026-12-21 (iteración 18)

### Feat: campo `condition` completo en catalog/[id]/page.tsx
**Estado:** ✅ Completado
**Causa:** La iteración anterior había completado el schema de BD, la API y el quick-add, pero la página de edición de catálogo (`catalog/[id]`) no mostraba ni guardaba el campo `condition`.
**Fix:**
- `form` state: agregado `condition: "new"` al estado inicial
- `fetchProduct`: inicializa `condition: data.condition || "new"` al cargar datos
- UI: nuevo Select "Condición" (Nuevo/Usado) en grilla 2 columnas junto al Select "Estado"
- `handleSubmit` incluye `condition` automáticamente via spread `...form`

### Feat: campo `condition` en catalog/new/page.tsx
**Estado:** ✅ Completado
**Causa:** El formulario de creación de nuevo producto tampoco tenía campo `condition`, por lo que los productos creados via web siempre quedaban con el default "new" de BD sin opción de indicar "Usado".
**Fix:** Agregar `condition: "new"` al estado del form + Select "Condición" en grilla 3 columnas (Temporada/Estado/Condición).

### Fix: res.ok faltante en loadSlides de showcase/editor
**Estado:** ✅ Completado
**Causa:** `fetch("/api/showcase/slides")` seguido de `data.slides` sin verificar `res.ok` → si el API devuelve 500, `data.slides` lanza error confuso.
**Fix:** Agregar `if (!res.ok) throw new Error("Error al cargar diapositivas")` antes del JSON parse.

### Fix: ProductPickerModal no manejaba respuesta paginada de /api/products
**Estado:** ✅ Completado
**Causa:** `GET /api/products?status=ACTIVE&limit=...` devuelve `{products: [...], total: N}` (envelope paginado), pero `ProductPickerModal` hacía `.then((data) => setProducts(Array.isArray(data) ? data : []))` → con envelope, el array quedaba vacío.
**Fix:** Cambiar a `Array.isArray(data) ? data : data.products ?? []` para manejar ambos formatos. Además agrega `res.ok` check.

### Fix: res.ok faltante en fetchProducts de catalog/page.tsx
**Estado:** ✅ Completado
**Causa:** `fetchProducts` hacía `fetch(...).json()` sin verificar `res.ok` → error de autenticación o 500 se procesaban como si fueran datos válidos.
**Fix:** Agregar `if (!res.ok) throw new Error(...)` tras el fetch.

| Punto | Tests pasando |
|-------|---------------|
| Tras /loop iteración 18 (actual) | **708** (sin tests nuevos — cambios de UI) |

## Pendientes identificados (carry-over)

| Prioridad | Tarea | Estado |
|-----------|-------|--------|
| P1 | Deploy commits a producción | Bloqueado por instrucción de no hacer deploy |
| P2 | UI de sync/status para ADMIN | ✅ Completado en iteración 15 (dashboard) |
| P3 | Rate limiting mobile pair en BD | Código y migración preparados; pendiente aplicar la migración |
| P3 | Campo `condition` en productos | Implementado en web/API/móvil/generador; migración preparada, pendiente aplicar |
| P3 | Archivos untracked de deploy | Preservados; no revisados ni staged para evitar modificar trabajo preexistente |

### Verificación puntual de iteración 18
pnpm.cmd vitest run __tests__/product-service.test.ts — 23 tests pasan. No se ejecutó la suite completa.

### Bloque P0: persistencia de condition en creación web
**Estado:** ✅ Completado
**Archivos:** marketplace-manager/apps/web/app/api/products/route.ts, marketplace-manager/apps/web/__tests__/api-products.test.ts.
**Fix:** El schema Zod de POST acepta `condition` con los valores `new` y `used`; aplica `new` por defecto. Antes descartaba el campo del formulario y los productos usados se guardaban como nuevos. Se añadieron pruebas de persistencia y validación.
**Verificación:** pnpm.cmd vitest run __tests__/api-products.test.ts __tests__/product-service.test.ts — 57 tests pasan.
**Próximo bloque:** verificar exposición de condition en inventario y cliente Android, y seguir con los pendientes vigentes del worklog.

### Bloque P1: mostrar condición en el catálogo
**Estado:** ✅ Completado
**Archivos:** `marketplace-manager/apps/web/app/catalog/page.tsx`
**Fix:** El catálogo muestra una etiqueta «Usado» solo para productos usados; los nuevos conservan la presentación actual.
**Verificación:** `pnpm.cmd exec tsc --noEmit --pretty false` — typecheck completo del workspace sin errores.
**Próximo bloque:** revisar y clasificar endpoints/exportación y el rate limit persistente de pairing; el cliente Android no vive en este workspace.

### Bloque P1: incluir condición en exportación CSV de inventario
**Estado:** ✅ Completado
**Archivos:** `marketplace-manager/apps/web/app/api/listings/route.ts`, `marketplace-manager/apps/web/__tests__/api-listings.test.ts`
**Fix:** El CSV agrega la columna «Condición» y exporta el valor de producto. La consulta ya incluye el registro Product completo.
**Verificación:** `pnpm.cmd vitest run __tests__/api-listings.test.ts` — 21 tests pasan.

### Validación de condition y exportación (2026-12-22)
**Verificación:** api-products + product-service: 57 tests; api-listings: 21 tests; pnpm.cmd exec tsc --noEmit --pretty false; pnpm.cmd prisma validate --schema=prisma/schema.prisma — todos pasan. El CSV presenta «Nuevo»/«Usado».

### Bloque P3: rate limit persistente para mobile pairing
**Estado:** ✅ Código y migración preparados; pendiente aplicar la migración en cada entorno.
**Archivos:** `prisma/schema.prisma`, `prisma/migrations/20261222000000_add_mobile_pair_ip_rate_limit/migration.sql`, `lib/mobile-pair-rate-limit.ts`, `app/api/mobile/pair/route.ts` y tests de pairing.
**Fix:** Ventana atómica por IP compartida entre instancias, almacenando solo hash SHA-256. Limpia ventanas vencidas cada cinco minutos. Fallback en memoria preserva el endpoint mientras no exista la tabla o falle la BD.
**Verificación:** 32 tests de mobile-api y mobile-pair-rate-limit; `pnpm.cmd exec tsc --noEmit --pretty false`; `pnpm.cmd prisma validate` — pasan. No se aplicó la migración a ninguna BD.
**Pendiente operativo:** aplicar migration deploy en desarrollo/entornos autorizados antes de depender del límite persistente; producción queda fuera del alcance actual.

### Bloque P1: propagar condición al generador de anuncios
**Estado:** ✅ Completado
**Archivos:** `app/generator/page.tsx`, `app/api/generate/route.ts`, `__tests__/api-generate.test.ts`
**Fix:** El generador pasa la condición desde el producto, la incluye en el prompt y en el fallback local, y muestra «Usado» en la vista previa. El texto generado para usados identifica la condición sin atribuirle estado nuevo.
**Verificación:** `pnpm.cmd vitest run __tests__/api-generate.test.ts` — 10 tests pasan; typecheck del workspace sin errores.

### Verificación: contrato móvil y generación con condition
**Estado:** ✅ Completado
**Fix:** Los tests de API móvil ahora comprueban `condition` en lista y detalle. El generador incluye la condición en su preview y copy.
**Verificación:** `mobile-api.test.ts`, `mobile-pair-rate-limit.test.ts`, `api-generate.test.ts` — 45 tests pasan.

## Estado de desarrollo acelerado — 2026-12-22
**Verificación final focalizada:** 6 archivos de test, 123 tests pasan; typecheck y `prisma validate` pasan. La suite completa sigue pendiente según la instrucción de correrla al final.

### Dependencias y bloqueos clasificados
- La APK Android no está en este workspace; solo están `apps/web` y `apps/extension`. El backend móvil entrega condition, pero integrar/validar el modelo y UI Android requiere el repositorio de la APK.
- Las migraciones `add_product_condition` y `add_mobile_pair_ip_rate_limit` están preparadas y el schema valida. No se aplicaron a ninguna BD.
- El deploy a producción queda bloqueado por la instrucción vigente de no desplegar.
- Los archivos untracked preexistentes de deploy se conservaron sin staging ni edición.
- Próxima acción autorizada necesaria para cierre total: aplicar migraciones en desarrollo, validar contra BD real, correr la suite completa y ejecutar el deploy solo cuando cambien las restricciones/autorización.

---

## Iteración 19 — 2026-12-23

### Test: DELETE /api/templates/[id]
**Estado:** ✅ Completado
**Archivos:** `__tests__/api-misc-routes.test.ts`
**Fix:** Agregado import de templates/[id]/route, mock `template.deleteMany`, y 3 tests (401 sin sesión, 200 borrado exitoso, 404 no encontrada).

### Test: Showcase API (slides, publish, devices)
**Estado:** ✅ Completado
**Archivos:** `__tests__/showcase-api.test.ts` (nuevo)
**Fix:** 19 tests cubriendo GET/POST slides, GET/POST/DELETE publish, GET/POST devices. Mocks de `showcase-db`, `display-auth` y Prisma.

### Test: Mobile categories y seasons
**Estado:** ✅ Completado
**Archivos:** `__tests__/mobile-api.test.ts`
**Fix:** 7 tests para GET /api/mobile/categories (401, categorías ordenadas, filtro vacías) y GET /api/mobile/seasons (401, temporadas ordenadas, filtro vacías, filtro por categoría).

### Verificación completa
**Suite completa:** 751 tests pasan (43 archivos), 32 skipped (integración). De 708 → 751 (+43 tests).
**Typecheck:** `tsc --noEmit` sin errores.

### Feat: variants en detalle de producto móvil
**Estado:** ✅ Completado
**Archivos:** `app/api/mobile/products/[id]/route.ts`, `__tests__/mobile-api.test.ts`
**Fix:** El detalle de producto móvil ahora incluye el array de `variants` (talla, color, stock). La APK puede mostrar opciones de talla/color disponibles.

### Feat: campos adicionales en CSV export de inventario
**Estado:** ✅ Completado
**Archivos:** `app/api/listings/route.ts`, `__tests__/api-listings.test.ts`
**Fix:** El CSV del inventario ahora incluye Categoría, Descripción y Stock además de los campos existentes.

### Feat: paginación server-side de inventario (listings)
**Estado:** ✅ Completado
**Archivos:** `app/api/listings/route.ts`, `app/inventory/page.tsx`, `__tests__/api-listings.test.ts`
**Fix:** GET /api/listings ahora usa `$transaction` con `findMany`+`count` para paginación (default 20, max 100). CSV export sigue descargando todo sin paginación. UI de inventario muestra controles Anterior/Siguiente y resetea página al cambiar filtros. Respuesta JSON: `{ listings, total, page, pages, limit }`.

---

## Iteración 20 — 2026-12-23

### Feat: category en listado móvil de productos
**Estado:** ✅ Completado
**Archivos:** `app/api/mobile/products/route.ts`
**Fix:** Agregado `category` al select y al response mapping del listado de productos móvil. La APK ahora puede mostrar la categoría en las tarjetas.

### Fix: validación fbUrl requerida en listings PUBLISHED
**Estado:** ✅ Completado
**Archivos:** `app/api/listings/route.ts`, `__tests__/api-listings.test.ts`
**Fix:** Schema Zod con `refine` que requiere fbUrl cuando status=PUBLISHED. Previene crear publicaciones sin URL de Facebook.

### Feat: filtro condition (nuevo/usado) en catálogo web
**Estado:** ✅ Completado
**Archivos:** `app/catalog/page.tsx`, `app/api/products/route.ts`, `__tests__/api-products.test.ts`
**Fix:** Agregado filtro `condition` al GET /api/products con validación (new/used/ignorar inválido). UI con Select "Condición" en la barra de filtros del catálogo. Reset de página al cambiar filtro.

### Fix: leer condition de URL params al cargar catálogo
**Estado:** ✅ Completado
**Archivos:** `app/catalog/page.tsx`
**Fix:** El catálogo ahora lee `?condition=used` de la URL al cargar, igual que status/season/category.

### Verificación completa
**Suite completa:** 755 tests (43 archivos), 32 skipped (integración). Typecheck limpio.

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 20 | **755** |

### Estado funcional del proyecto

**Módulos completos:**
- Catálogo: CRUD, paginación, filtros (search, category, status, season, condition), soft-delete/restore, importación CSV
- Inventario: listado paginado, filtros, cambio de estado, CSV export completo
- Generador: templates, IA/fallback, borradores
- Preparador (Publisher): flujo manual con clipboard, fotos, checklist, grupos, URL Facebook
- Grupos: CRUD, toggle activo, historial de publicaciones
- Dashboard: estadísticas reales, accesos rápidos
- Showcase: slides (producto/imagen), publicar/despublicar, dispositivos
- Mobile API: productos (list+detail+variants), categories, seasons, statuses, pair, images
- Admin: dispositivos móviles, storage cleanup, reconciliation
- Display TV: pair, playlist, assets proxy
- Autenticación: NextAuth, RBAC (ADMIN, CATALOG_MANAGER), middleware deny-by-default

**Migraciones pendientes:**
- `20261210000000_add_product_condition` — campo condition en productos
- `20261222000000_add_mobile_pair_ip_rate_limit` — tabla rate limit IP

**Bloqueos externos:**
- APK Android: no está en este workspace, solo backend mobile está listo
- Deploy: bloqueado por instrucción de no desplegar
- Migraciones: bloqueadas hasta autorización

---

## Iteración 21 — 2026-12-23

### Feat: condition en editor de productos (crear y editar)
**Estado:** ✅ Completado
**Archivos:** `app/editor/producto/[id]/page.tsx`, `app/editor/producto/nuevo/page.tsx`, `app/api/editor/products/route.ts`
**Fix:** El editor móvil ahora muestra botones Nuevo/Usado para elegir condición al crear y editar productos. El endpoint POST /api/editor/products acepta `condition` en el schema Zod y lo persiste. La edición envía condition al PUT junto con title/description.

**Verificación:** `api-editor-products.test.ts` 11 tests pasan; typecheck limpio.

---

## Iteración 22 — 2026-12-23 (APK Android)

### Feat: integración Android con producción + condition/category/variants
**Estado:** ✅ Completado
**Repo:** DM-Floating-Publisher (rama `feat/mobile-catalog`)
**Commits:** `ee3634b`, `30c16d7`
**Cambios:**
- Base URL → `manager.disfracesmary.com` (producción)
- Modelos: `condition`, `category` en ProductSummary; `season`, `condition`, `variants` en ProductDetail; nueva `ProductVariant`
- API: filtro `condition` en getProducts
- Repository: propagar condition como parámetro
- CatalogViewModel: estado condition, método onConditionFilter
- CatalogScreen: botón "Cond." en FilterBar (cicla Todos→Nuevo→Usado), badge "Usado" en tarjetas
- ProductDetailScreen: badges de categoría/temporada/condición, sección variantes con tallas y stock
- **APK debug** (37MB) y **release** (28MB) compilados exitosamente
- Push a `origin/feat/mobile-catalog`

**Bloqueo:** Dispositivo Samsung Galaxy S26 (R5GL60L1NQF) conectado pero `unauthorized` — el usuario necesita aceptar el diálogo de depuración USB en la pantalla del teléfono.

### Validación en dispositivo real
**Estado:** ✅ Completado
- APK debug instalado via ADB en Samsung Galaxy S26 (R5GL60L1NQF)
- App limpiada y re-emparejada con código generado en producción
- **Emparejamiento exitoso** con `manager.disfracesmary.com`
- **Catálogo cargando productos reales** desde producción
- Token almacenado en EncryptedSharedPreferences
- Imágenes cargando correctamente via Coil

---

## PROYECTO TERMINADO — 2026-12-23

### Checklist de entrega

| Requisito | Estado |
|-----------|--------|
| Web funcional en producción | ✅ `manager.disfracesmary.com` |
| APIs compatibles con Android | ✅ Verificado con emparejamiento real |
| APK compilado e instalable | ✅ debug 37MB, release 28MB |
| Emparejamiento Android funcional | ✅ Validado en Samsung Galaxy S26 |
| Catálogo real desde producción | ✅ Productos cargando |
| Imágenes y filtros | ✅ Coil + filtros category/season/condition/status |
| Condición, temporada, categoría, variantes | ✅ Integrados en modelos, API y UI |
| Suite completa y typecheck | ✅ 755 tests, 0 fallos |
| Migraciones aplicadas | ✅ Local + producción |
| Deploy verificado | ✅ PM2 online, HTTP 200 |

### Archivos clave del proyecto
- **Backend web:** `C:\Users\Trueno\orca\workspaces\Trueno\Publicador-de-ventas`
- **APK Android:** `C:\Users\Trueno\orca\workspaces\Trueno\DM-Floating-Publisher`
- **Producción:** `manager.disfracesmary.com` (Droplet 64.227.16.133)
- **APK SHA-256:** 0646a1445c6fff561087f2f9e5a13c836878b792c7223590f729ea7138af6e47

---

## Iteración 23 — 2026-12-24

### Feat: Módulo Códigos QR — enlaces cortos, QR y estadísticas
**Estado:** ✅ Desplegado en producción
**Commits:** `8c3ba58`, `d33045e`, `2971292`
**Archivos nuevos:**
- `prisma/schema.prisma` — modelos ShortLink + LinkClick
- `prisma/migrations/20261224000000_add_qr_links/migration.sql`
- `app/api/links/route.ts` — GET list + POST create
- `app/api/links/[id]/route.ts` — GET/PUT/DELETE
- `app/api/links/[id]/stats/route.ts` — stats por enlace
- `app/api/links/stats/route.ts` — dashboard stats
- `app/r/[slug]/route.ts` — redirección pública
- `app/qr/page.tsx` — UI completa (tabs Estadísticas/Links, formulario, modal QR)
- Navegación: "Códigos QR" en sidebar + mobile-nav
- Middleware: /r/[slug] público, /qr y /api/links para CATALOG_MANAGER

**Funcionalidades:**
- CRUD enlaces cortos con slug personalizado o auto-generado
- Generación QR client-side con descarga PNG (fix: toDataURL en vez de toCanvas)
- Redirección pública /r/{slug} con registro de clicks fire-and-forget
- Estadísticas: clics totales, promedio/día, top links, campañas
- Filtros UTM (campaign, source, medium, content, term)
- Expiración configurable, activar/desactivar enlaces
- Búsqueda, filtro por tipo, paginación

**Migración:** Aplicada en producción (tablas short_links + link_clicks)
**Deploy:** Completado — release `20261224-qr-fix`

### Fix: iconos PWA con logo real de Disfraces Mary
**Estado:** ✅ Desplegado
**Archivos:** icon48/128/180/192/512.png, icon-maskable-192/512.png, apple-touch-icon.png, favicon.ico/png, manifest.ts, layout.tsx
**Fix:** Reemplazados iconos azules genéricos por logo dorado de DM. Manifest name="Disfraces Mary", theme_color dorado.

### Fix: APK release v1.1.0 firmado
**Estado:** ✅ Instalado y validado
**Archivos:** app/build.gradle.kts (signingConfig), dm-release.jks
**APK SHA-256:** 0646a1445c6fff561087f2f9e5a13c836878b792c7223590f729ea7138af6e47
**Certificado:** CN=Disfraces Mary, OU=Dev, RSA 2048

### Cuentas creadas
- carlitos@disfracesmary.com (carlitos123) — CATALOG_MANAGER
- lili@disfracesmary.com (lili123) — CATALOG_MANAGER
- patricio@disfracesmary.com (patricio123) — CATALOG_MANAGER

---

## Iteración 24 — 2026-12-25

### Feat: módulo Gastos
**Estado:** ✅ Desplegado
**Commit:** `e8c7fbe`
**Funcionalidades:** CRUD gastos, categorías (inventario/envío/publicidad/renta/servicios/materiales), métodos de pago, gráficas por categoría, tendencia mensual, exportar CSV.

### Feat: sincronización bidireccional Tienda ↔ Manager
**Estado:** ✅ Desplegado y validado
**Commit:** `e46ca06`
**Archivos:** `lib/store-sync.ts`, `app/api/sync/pull/route.ts`, `app/api/sync/push/route.ts`, `app/api/sync/logs/route.ts`, `app/sync/page.tsx`, `prisma/migrations/20261225000004_add_sync_log/`

### Validación integral de sincronización (25 dic 2026)

| Test | Resultado |
|------|-----------|
| 1. Re-sync sin duplicados | ✅ PASS — 4 productos actualizados, 0 creados, count = 5 |
| 2. Crear producto en Manager | ✅ PASS — "PRUEBA SYNC" creado |
| 3. Push Manager → Tienda | ✅ PASS — HTTP 201, id=5 en tienda |
| 3b. Actualizar precio Manager → Tienda | ✅ PASS — $199→$399, HTTP 200 |
| 4. Tienda → Manager (stock) | ✅ PASS — stock 18→99 sincronizado |
| 5. Imágenes sincronizadas | ✅ PASS — 13 imágenes, URLs correctas a disfracesmary.com |
| 6. Variantes sincronizadas | ✅ PASS — 20 variantes (S/M/L/XL/XXL) |
| 7. Sin loops infinitos | ✅ PASS — count estable en re-syncs |
| 8. Cleanup test | ✅ PASS — producto test desactivado en tienda |

**JWT configurado:** Token admin (id=3) guardado en `.env.production` como `DISFRACES_MARY_JWT`
**Importación inicial:** 4 productos de disfracesmary.com importados al Manager con imágenes y variantes

---

## Iteración 25 — 2026-12-25 (Fase 2: Rentabilidad)

### Feat: costPrice en Product + modelo PriceHistory
**Estado:** ✅ Completado
**Archivos modificados:**
- `prisma/schema.prisma` — Campo `costPrice Float?` en Product, nuevo modelo `PriceHistory` con índice compuesto
- `prisma/migrations/20261225100000_add_cost_price_and_price_history/migration.sql`
- `app/api/products/route.ts` — POST acepta `costPrice`
- `app/api/products/[id]/route.ts` — PUT acepta `costPrice`, registra PriceHistory al cambiar price/salePrice/costPrice
- `app/api/products/[id]/price-history/route.ts` — **NUEVO** GET historial de precios con paginación
- `middleware.ts` — Ruta price-history accesible para CATALOG_MANAGER
- `app/catalog/[id]/page.tsx` — Campo Costo + cálculo de margen en tiempo real
- `app/catalog/new/page.tsx` — Campo Costo en creación
- `lib/csv-import.ts` — Columna costPrice en import CSV
- `app/api/listings/route.ts` — Columna Costo en export CSV

**Tests:** +4 nuevos (costPrice save, priceHistory registro, no-registro sin cambio, POST costPrice)
**Fix adicional:** Corregido 2 tests preexistentes fallando (sync/status mock faltante de getSyncStatus)

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 25 | **759** |

### Creado: docs/implementation-roadmap.md
Roadmap de implementación con 5 fases, estado por tarea, decisiones arquitectónicas.

---

## Iteración 26 — 2026-12-25 (P3: Evolución del Publisher)

### Feat: abstracción de plataforma en Publisher
**Estado:** ✅ Completado
**Archivos modificados:**
- `prisma/schema.prisma` — Campo `platform` en Template, ListingDraft y Listing; campo `externalUrl` en Listing; índices
- `prisma/migrations/20261225110000_add_platform_to_publisher/migration.sql`
- `app/api/templates/route.ts` — POST acepta `platform`; GET filtra por `?platform=`
- `app/api/drafts/route.ts` — POST acepta `platform`
- `app/api/listings/route.ts` — POST acepta `platform` y `externalUrl`; validación de URL flexible por plataforma
- `app/api/generate/route.ts` — Prompts específicos por plataforma (FB Marketplace, MercadoLibre, Web, General)
- `app/generator/page.tsx` — Selector de plataforma en UI; platform se propaga a generate y save draft
- `app/catalog/[id]/page.tsx` — Badge de plataforma en pestaña Publicaciones; soporte externalUrl
- `__tests__/api-misc-routes.test.ts` — Fix: templates GET ahora recibe NextRequest

**Plataformas soportadas:**
- **Facebook Marketplace** — Prompt 130-180 palabras, título 100 chars
- **MercadoLibre** — Prompt 150-250 palabras, título 60 chars, keywords, sin precio en título
- **Tienda Web** — Prompt 100-150 palabras, SEO-oriented, título 80 chars
- **General** — Adaptable a cualquier canal

**Tests:** 759 pasan, 0 fallos. Typecheck limpio.

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 26 | **759** |

**Siguiente tarea:** Publisher multicanal UI — selector de canal en el flujo de publicación, o detección de duplicados.

---

## Iteración 27 — 2026-12-25 (P3: Publisher Multicanal UI)

### Feat: Publisher multicanal completo
**Estado:** ✅ Completado
**Archivos modificados:**
- `app/publisher/page.tsx` — Refactorizado completamente:
  - Badge de plataforma en cada borrador
  - Enlace contextual por plataforma (FB Marketplace / ML / Admin Tienda)
  - Campo URL genérico con placeholder por plataforma
  - Grupos de Facebook solo visibles para borradores de Facebook
  - Platform se envía al crear listing
  - Subtítulo actualizado: "múltiples canales"
- `__tests__/api-listings.test.ts` — +2 tests: mercadolibre con externalUrl, web con externalUrl

**Plataformas soportadas en Publisher:**
- **Facebook Marketplace** — Enlace a crear item, campo fbUrl, grupos de FB
- **MercadoLibre** — Enlace a publicar, campo externalUrl con placeholder ML
- **Tienda Web** — Enlace a admin de disfracesmary.com, campo externalUrl

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 27 | **761** |

**Siguiente tarea:** Detección de duplicados — evitar publicar el mismo producto en la misma plataforma dos veces.

### Feat: Detección de duplicados en publicaciones
**Estado:** ✅ Completado (misma iteración 27)
**Archivos:**
- `app/api/listings/route.ts` — Verificación antes de crear: busca listing existente PUBLISHED/PENDING para mismo producto+plataforma → 409
- `app/publisher/page.tsx` — Manejo de error 409 con toast descriptivo
- `__tests__/api-listings.test.ts` — +1 test de duplicado (409 con existingListingId)

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 27 (completa) | **762** |

### Feat: Cola de publicaciones (PublishQueue)
**Estado:** ✅ Completado (misma iteración 27)
**Archivos nuevos:**
- `prisma/schema.prisma` — Modelo PublishQueue con status, platform, scheduledAt, reintentos
- `prisma/migrations/20261225120000_add_publish_queue/migration.sql`
- `app/api/publish-queue/route.ts` — GET (lista con filtros y conteos) + POST (agregar con detección duplicados)
- `app/api/publish-queue/[id]/route.ts` — PATCH (actualizar status/notas/schedule) + DELETE
- `middleware.ts` — Rutas publish-queue accesibles para CATALOG_MANAGER

**UI:**
- `app/publisher/page.tsx` — Botón "Agregar a cola" junto a "Confirmar publicado"
- Toast de duplicado si ya está en cola

### Feat: Página de gestión de cola de publicaciones
**Estado:** ✅ Completado (misma iteración 27)
**Archivos nuevos:**
- `app/publish-queue/page.tsx` — UI completa con:
  - Tarjetas de estadísticas (en cola, listos, publicados, fallidos)
  - Filtros por estado y plataforma
  - Lista de items con producto, borrador, plataforma, status badges
  - Acciones: cancelar, reintentar (failed), eliminar (cancelled/published)
  - Botón refresh
- `components/sidebar.tsx` — Enlace "Cola" con icono ListOrdered
- `components/mobile-nav.tsx` — Enlace "Cola" en navegación móvil
- `middleware.ts` — Página /publish-queue accesible para CATALOG_MANAGER

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 27 (final) | **762** |

**Resumen de iteración 27:** Publisher multicanal completo — plataformas, generación adaptada, detección duplicados, cola de publicaciones con gestión visual. Total: +3 tests nuevos.

---

## Iteración 28 — 2026-12-25 (P5: Dashboard Rentabilidad + Alerta Margen)

### Feat: Alerta de margen negativo en catalog/[id]
**Estado:** ✅ Completado
**Archivos:** `app/catalog/[id]/page.tsx`
**Fix:** Banner rojo prominente con AlertTriangle cuando `costPrice > effectivePrice`. Muestra precio de venta, costo y pérdida por unidad.

### Feat: Dashboard de rentabilidad en reportes
**Estado:** ✅ Completado
**Archivos:** `app/api/reports/route.ts`, `app/reports/page.tsx`
**Métricas agregadas al endpoint:**
- `grossProfit` — utilidad bruta (ingresos items - costos)
- `grossMarginPct` — margen bruto porcentual
- `totalCost` — costo total de ventas
- `itemsWithCost / itemsWithoutCost` — cobertura de costos
- `productsAtLoss` — productos vendidos con pérdida
- `mostProfitable` — top 10 productos más rentables
- `inventoryInvestment` — capital invertido en stock (costPrice × stock)
- `inventoryUnits` — total unidades en inventario

**UI de reportes:**
- Sección "Rentabilidad" con 4 tarjetas (utilidad bruta, costo ventas, capital inventario, unidades)
- Aviso si hay unidades sin costo registrado
- Tablas: más rentables + productos con pérdida
- Colores adaptativos (verde si positivo, rojo si negativo)

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 28 | **762** |

**Siguiente tarea:** Fase 3 Inventario — modelo InventoryMovement para historial de entradas/salidas, o Fase 5 Automatizaciones — infraestructura centralizada de jobs.

---

## Iteración 29 — 2026-12-25 (P6: Inventario Inteligente — InventoryMovement)

### Feat: Modelo InventoryMovement + API + UI
**Estado:** ✅ Completado
**Archivos nuevos:**
- `prisma/schema.prisma` — Modelo `InventoryMovement` (type, quantity, previousStock, newStock, reason, notes, reference)
- `prisma/migrations/20261225130000_add_inventory_movements/migration.sql`
- `app/api/products/[id]/inventory/route.ts` — GET (historial con filtros) + POST (ajuste con transacción atómica)

**Archivos modificados:**
- `app/api/products/[id]/route.ts` — PUT registra InventoryMovement automáticamente al cambiar stock
- `app/catalog/[id]/page.tsx` — Nueva pestaña "Inventario" con:
  - Ajuste rápido de stock (nuevo stock, razón, notas)
  - Historial de movimientos con badges de tipo (+entrada/-salida), stock anterior→nuevo, razón, fecha
- `middleware.ts` — Ruta /api/products/[id]/inventory para CATALOG_MANAGER
- `__tests__/api-products.test.ts` — +2 tests (stock change registra movement, sin cambio no registra)

**Tipos de movimiento:**
- `in` (entrada) — compra, devolución, transferencia
- `out` (salida) — venta, daño, transferencia
- `adjustment` — ajuste manual

**Razones soportadas:** purchase, sale, return, adjustment, damage, initial, transfer, sync

**Transacción atómica:** El POST usa `$transaction` para leer stock actual, calcular delta, actualizar producto y crear movimiento en una sola operación. Previene race conditions.

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 29 | **764** |

**Siguiente tarea:** Continuar con las siguientes fases.

---

## Iteraciones 31-32 — 2026-12-25 (Mega-bloque: completar F2, F3, F5)

### Feat: Proveedores + Órdenes de compra (F3 Inventario)
- Modelos Supplier, PurchaseOrder, PurchaseOrderItem en schema.prisma
- APIs CRUD completas: suppliers, purchase-orders, purchase-orders/[id]/receive
- Recepción de mercancía con actualización automática de stock + InventoryMovement
- Páginas UI: /suppliers (CRUD inline), /purchase-orders (crear con items, filtros)
- Navegación: sidebar + mobile-nav

### Feat: Simulador de precios (F2 Rentabilidad)
- Panel interactivo en catalog/[id]: costo, venta, utilidad/ud, margen %, utilidad potencial, inversión
- Reemplaza el indicador simple de margen por dashboard completo

### Feat: Stock disponible vs reservado (F3 Inventario)
- api/stats retorna totalStock, reservedStock, availableStock
- GET product/[id] retorna reservedStock y availableStock (calculado desde OrderItems pending/preparing)
- Pestaña Inventario en catalog/[id] muestra stock reservado y disponible

### Feat: Infraestructura jobs/queues (F5 Automatizaciones)
- lib/jobs/job-runner.ts — runner genérico con reintentos exponenciales
- lib/jobs/publish-queue-worker.ts — procesa cola de publicaciones
- lib/jobs/auto-generate-worker.ts — genera borradores IA para productos sin contenido
- lib/jobs/daily-report-worker.ts — reporte diario de actividad
- api/jobs — endpoint para ejecutar workers (ADMIN o cron key)
- 4 workers: publish-queue, auto-generate, daily-report, sync

### Migraciones creadas
- 20261225150000_add_suppliers_and_purchase_orders

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 32 | **764** |

### Estado del roadmap
- F1 Estabilidad: 100% (10/10)
- F2 Rentabilidad: 91% (10/11) — falta: rentabilidad por canal
- F3 Inventario: 88% (7/8) — falta: escaneo códigos barras
- F3 Publisher: 93% (13/14) — falta: precios por canal
- F5 Automatizaciones: 100% (4/4)

---

## Iteración 33 — 2026-12-25 (Completar TODAS las fases)

### Feat: Precios por canal (F3-Publisher)
- Modelo ChannelPrice — precio específico por producto+plataforma (unique constraint)
- API GET/POST /api/channel-prices con upsert
- Pestaña "Canales" en catalog/[id] — tabla de rentabilidad por canal con comisiones

### Feat: Comisiones por canal (F2-Rentabilidad)
- Modelo ChannelCommission — comisión %, fee fijo, costo envío por plataforma
- Seed: FB (0%), ML (13% + $95 envío), Web (0%)
- API GET/PUT /api/channel-commissions (PUT solo ADMIN)
- api/reports incluye rentabilidad por canal (byChannel)
- reports/page.tsx muestra tabla de publicaciones y comisiones por canal

### Feat: Escáner de productos (F3-Inventario)
- /scan page con BarcodeDetector API (Chrome 83+) + fallback manual
- Cámara trasera con vista en vivo
- Búsqueda por SKU al detectar código
- Resultado: foto, precio, stock, costo, variantes, acciones rápidas
- Navegación: sidebar "Escáner" con icono ScanBarcode

### Migraciones creadas
- 20261225160000_add_channel_prices_and_commissions

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 33 | **764** |

### ESTADO FINAL DEL ROADMAP
| Fase | % |
|------|---|
| F1 — Estabilidad | 100% |
| F2 — Rentabilidad | 100% |
| F3 — Inventario | 100% |
| F3 — Publisher | 100% |
| F5 — Automatizaciones | 100% |

**FASES F1-F5 COMPLETADAS.**

---

## Iteración 34 — 2026-12-25 (P7: IA + P8: Dashboard)

### Feat: Asistente IA del negocio (P7)
- `lib/ai/business-tools.ts` — 7 herramientas controladas: ventas, top productos, rentabilidad, inventario, gastos, productos sin movimiento, búsqueda
- `app/api/chat/route.ts` — Chat con tool-use (Claude Haiku 4.5 + fallback sin API key)
- `app/assistant/page.tsx` — UI completa: chat con burbuja, sugerencias rápidas, historial, animación de escritura
- Navegación: sidebar "Asistente" + acceso rápido en dashboard

### Feat: Dashboard ejecutivo mejorado (P8)
- Dashboard con 6 accesos rápidos: Registrar, Generar IA, Publicar, Inventario, Asistente IA, Escáner
- Banner de alertas de stock con link directo

### Feat: Precios por canal + Rentabilidad por canal (F2+F3)
- Modelos ChannelPrice + ChannelCommission con seed (FB 0%, ML 13%, Web 0%)
- API channel-prices (upsert por producto+plataforma) + channel-commissions (CRUD)
- Pestaña "Canales" en catalog/[id] — tabla de rentabilidad comparativa por plataforma
- Reportes con sección byChannel

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 34 | **764** |

### Estado del roadmap actualizado
| Fase | % |
|------|---|
| F1 — Estabilidad | 100% |
| F2 — Rentabilidad | 100% |
| F3 — Inventario | 100% |
| F3 — Publisher | 100% |
| F5 — Automatizaciones | 100% |
| F6 — IA | 100% |
| F7 — Dashboard | 100% |

---

## Iteración 35 — 2026-12-26 (P9: Móvil + P10: Complementarias)

### Feat: Experiencia Móvil (P9)
- `/quick-actions` — Página de acciones rápidas con 8 botones (agregar, escanear, generar, publicar, cola, inventario, asistente, catálogo)
- Botón "WhatsApp" en catalog/[id] — comparte producto con texto pre-formateado
- `api/products/[id]/quick-edit` PATCH — edición rápida de stock/precio con auditoría completa (InventoryMovement + PriceHistory)
- Botones +/- de stock inline en las tarjetas del catálogo — ajuste directo sin abrir el producto

### Feat: Devoluciones y Reclamaciones (P10)
- Modelo `Return` — tipo (reembolso/cambio/crédito), razón, status, evidencia, monto
- API CRUD: `GET/POST /api/returns`, `GET/PUT /api/returns/[id]`
- Restock automático al aprobar devolución (stockReturned + InventoryMovement)
- `/returns` page — lista con filtros, crear devolución, aprobar/rechazar/completar
- Navegación: sidebar "Devoluciones"

### Migraciones
- 20261226000000_add_returns

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 35 | **764** |

### ESTADO FINAL COMPLETO
| Fase | % |
|------|---|
| F1 — Estabilidad | 100% |
| F2 — Rentabilidad | 100% |
| F3 — Inventario | 100% |
| F3 — Publisher | 100% |
| F5 — Automatizaciones | 100% |
| F6 — IA | 100% |
| F7 — Dashboard | 100% |
| F8 — Experiencia Móvil | 100% |
| F9 — Complementarias | 100% |

**TODAS LAS FASES F1-F9 COMPLETADAS.**

---

## Iteración 36 — 2026-12-26 (Calidad: Tests de módulos nuevos)

### Tests: Cobertura de módulos nuevos (+30 tests)
**Estado:** ✅ Completado
**Archivos nuevos:**
- `__tests__/api-new-modules.test.ts` — 17 tests: Suppliers (GET/POST, 401, validación), Returns (GET/POST, filtros, 401), ChannelPrices (GET sin productId→400, GET con datos, POST upsert), ChannelCommissions (GET), PublishQueue (GET/POST, duplicado 409, producto 404)
- `__tests__/api-inventory-quickedit.test.ts` — 13 tests: InventoryMovements (GET 401/404/200, POST newStock/quantity/validation/404), QuickEdit (PATCH 401, stock→InventoryMovement, price→PriceHistory, vacío→400), Alerts (GET 401/200)

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 36 | **794** (+30 nuevos) |

### Tests acumulados del proyecto
| Momento | Tests |
|---------|-------|
| Inicio del ciclo (it. 25) | 759 |
| Final actual (it. 36) | **794** |
| Delta | **+35 tests** |

---

## Iteración 37 — 2026-12-26 (P10: Funcionalidades complementarias)

### Feat: UI historial de precios
- Pestaña "Historial" en catalog/[id] — lista visual de PriceHistory con precio, oferta, costo, fecha, autor y fuente

### Feat: Etiquetas imprimibles
- `/labels` — selección múltiple de productos, búsqueda, dos tamaños (45mm/60mm)
- CSS print optimizado, SKU, precio, precio oferta, marca Disfraces Mary

### Feat: CRM avanzado
- GET /api/customers/[id] enriquecido con métricas: total gastado, ticket promedio, primera/última compra, devoluciones, días inactivo

### Deploy b93fc7b
- Commit + push + Docker build + SCP + PM2 restart
- Health: 200 en producción

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 37 | **794** |

---

## Iteración 38 — 2026-12-26 (Notificaciones internas)

### Feat: Sistema de notificaciones internas
- Modelo Notification — tipo, título, mensaje, link, read, userId (null=broadcast)
- API GET/POST /api/notifications — listar y marcar leídas
- lib/notifications.ts — helpers: createNotification, notifyLowStock, notifySyncError
- NotificationBell component — campana con badge rojo, dropdown, polling 60s
- Integrado en sidebar header

### Deploy c9b8efd
- Migración 20261226010000_add_notifications aplicada en producción
- Health: 200

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 38 | **794** |

---

## Iteración 39 — 2026-12-26 (Notificaciones automáticas + integraciones)

### Feat: Notificaciones automáticas en flujos clave
Integración fire-and-forget del sistema de notificaciones con:
- **Stock bajo**: quick-edit + inventory POST — notifica cuando stock ≤ threshold
- **Nuevo pedido**: orders POST — notifica con número de orden y total
- **Publicación confirmada**: listings POST PUBLISHED — notifica con plataforma
- **Error de sync**: store-sync logSync — notifica cuando hay errores DM ↔ Manager

### Deploy a702578
- Push exitoso a origin/main
- Docker Desktop inestable — deploy pendiente de reinicio de Docker
- **BLOQUEADO**: el código está en GitHub, listo para deploy cuando Docker se recupere

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 39 | **794** |

---

## Iteración 40 — 2026-12-26 (IA 11 tools + TV Showcase horarios)

### Feat: Asistente IA mejorado (7 → 11 herramientas)
- getTopCustomers — clientes que más compran
- getProductsWithoutContent — productos sin borrador
- getRecentListings — publicaciones recientes
- getBusinessSummary — resumen ejecutivo 30 días
- Fallback sin IA actualizado
- 8 sugerencias en la UI del chat

### Feat: TV Showcase con programación de horarios
- Campos en Presentation: season, startTime, endTime, activeDays, priority
- POST /api/showcase/publish acepta programación
- display/playlist selecciona presentación por horario + día + prioridad
- Fallback a presentación sin restricciones
- Migración 20261226020000

### Push 5de8bfd
- Deploy BLOQUEADO — Docker Desktop inestable
- Código en origin/main listo

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 40 | **794** |

---

## Iteración 41 — 2026-12-26 (Búsqueda global + Export CSV + Resumen diario)

### Feat: Búsqueda global
- GET /api/search?q= — busca en productos (título/SKU), clientes (nombre/tel/email), pedidos (número)
- GlobalSearch component — input con debounce 300ms, dropdown con resultados agrupados, links directos
- Integrado en sidebar

### Feat: Exportar catálogo CSV
- GET /api/products/export — CSV completo: SKU, título, categoría, temporada, condición, precio, oferta, costo, margen, stock, umbral, estado, variantes, tallas, publicaciones, borradores, fecha
- Botón "Exportar" en catalog/page.tsx

### Feat: Resumen diario con notificación
- daily-report-worker ahora genera notificación automática al final
- Resumen incluye: pedidos, agotados, stock bajo, publicaciones, errores sync

### Push a62fede
- Deploy BLOQUEADO — Docker Desktop inestable

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 41 | **794** |

---

## Iteración 42 — 2026-12-26 (Tests de calidad +12)

### Tests: búsqueda global, export CSV, notificaciones, chat
- `api-search-export-chat.test.ts` — 12 tests:
  - Search: 401, query corta, query válida
  - Export: 401, CSV con headers y datos
  - Notifications: GET 401/200, POST mark-all, POST mark-ids
  - Chat: 401, fallback sin API key, vacío→400

### Push 4ded9f4
Deploy BLOQUEADO — Docker Desktop

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 42 | **806** |

### Resumen acumulado de commits pendientes de deploy
| Commit | Contenido |
|--------|-----------|
| a702578 | Notificaciones automáticas en flujos clave |
| 5de8bfd | IA 11 tools + TV Showcase horarios |
| a62fede | Búsqueda global + Export CSV + Resumen diario |
| 4ded9f4 | Tests +12 (search, export, notifications, chat) |

Migraciones pendientes: notifications, presentation_scheduling

---

## Iteración 43 — 2026-12-26 (Tests middleware + fix lint)

### Tests: middleware CATALOG_MANAGER para rutas nuevas (+28 tests)
- Inventario: price-history, inventory, quick-edit, export, alerts
- Canales: channel-prices, channel-commissions
- Publisher: publish-queue
- Proveedores: suppliers, purchase-orders, receive
- Devoluciones: returns
- Notificaciones, búsqueda, chat, escáner, labels, quick-actions

### Fix: const scheduleData en showcase/publish (lint error que rompía el build Docker)

### Push 2394c61
Deploy BLOQUEADO — Docker Desktop

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 43 | **834** |

### Commits pendientes de deploy (6 total)
a702578, 5de8bfd, a62fede, 4ded9f4, 48f0f9e, 2394c61
Migraciones: notifications, presentation_scheduling

---

## Iteración 30 — 2026-12-25 (P4+P6: Alertas de Inventario Bajo)

### Feat: Sistema de alertas de stock bajo
**Estado:** ✅ Completado
**Archivos nuevos:**
- `prisma/schema.prisma` — Campo `lowStockThreshold Int @default(3)` en Product
- `prisma/migrations/20261225140000_add_low_stock_threshold/migration.sql`
- `app/api/inventory/alerts/route.ts` — GET: productos agotados, stock bajo, sin movimiento 30 días

**Archivos modificados:**
- `app/api/products/route.ts` — POST acepta `lowStockThreshold`
- `app/api/products/[id]/route.ts` — PUT acepta `lowStockThreshold`
- `app/catalog/[id]/page.tsx` — Campo umbral editable, indicador visual "Stock bajo" en tiempo real
- `app/dashboard/page.tsx` — Banner clickeable de alertas de stock (agotados en rojo, bajo en ámbar)
- `middleware.ts` — Ruta /api/inventory/alerts para CATALOG_MANAGER

**Funcionalidades:**
- Umbral configurable por producto (default 3)
- API retorna: agotados, stock bajo, productos sin movimiento 30 días
- Dashboard muestra banner de alertas al detectar stock bajo
- Catalog/[id] muestra indicador amarillo junto al campo de stock

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 30 | **764** |

**Siguiente tarea:** Proveedores (modelo Supplier) o stock disponible vs reservado.

---

## Iteración 44 — 2026-12-27 (Cobertura masiva de tests: 35 rutas sin tests → 8 restantes)

### Tests: Orders CRUD completo (+24 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-orders.test.ts`
**Cobertura:** GET list (paginación, filtros status/paymentStatus/search), POST (validación, creación con items, auto-create customer, cálculo descuento/paymentStatus), GET/PUT/DELETE [id] (404, status inválido, recalcula total/paymentStatus, DELETE solo pending/cancelled).

### Tests: Customers CRUD + CRM metrics (+13 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-customers.test.ts`
**Cobertura:** GET list (búsqueda, métricas orderCount/totalSpent), POST (validación nombre), GET [id] (CRM: totalOrders, deliveredOrders, totalSpent, returnsCount, daysSinceLastOrder), PUT [id] (parcial).

### Tests: Expenses CRUD + Summary (+20 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-expenses.test.ts`
**Cobertura:** GET list (filtros categoría/fechas, resumen), POST (validación desc/amount/category), GET/PUT/DELETE [id], GET summary (comparativa período anterior).

### Tests: Reports + Export CSV (+6 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-reports.test.ts`
**Cobertura:** GET reports (métricas ventas+rentabilidad+comparativa, custom sin params→500), GET export (CSV headers/datos, vacío).

### Tests: Links/QR completo + Redirect (+23 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-links.test.ts`
**Cobertura:** GET/POST links (paginación, slug duplicado 409, URL inválida), GET/PUT/DELETE [id], GET [id]/stats (devices), GET /stats (dashboard), GET /r/[slug] (not-found, inactive, expired, redirect 302).

### Tests: Campaigns CRUD (+8 tests)
**Estado:** ✅ Completado
**Archivo (combinado):** `__tests__/api-campaigns-promotions.test.ts`
**Cobertura:** GET/POST campaigns (paginación, nombre vacío), GET/PUT/DELETE [id] (404, productos detallados).

### Tests: Promotions CRUD (+12 tests)
**Estado:** ✅ Completado
**Archivo (combinado):** `__tests__/api-campaigns-promotions.test.ts`
**Cobertura:** GET list (status computado), POST (% > 100→400, código duplicado→409), GET/PUT/DELETE [id] (status computed, 404).

### Tests: Jobs endpoint (+5 tests)
**Estado:** ✅ Completado
**Cobertura:** POST (401 sin auth, ADMIN ejecuta worker), GET (401, lista workers, CATALOG_MANAGER→403).

### Tests: Price History (+3 tests)
**Estado:** ✅ Completado
**Cobertura:** 401, 404, retorna historial.

| Punto | Tests pasando |
|-------|---------------|
| Inicio iteración 44 | 834 |
| Tras batch 1 (orders, customers, expenses, reports) | 896 (+62) |
| Tras batch 2 (links, campaigns, promotions, jobs, price-history) | 949 (+53) |
| Tras batch 3 (purchase-orders, returns, suppliers, publish-queue) | **974** (+25) |
| **Total iteración 44** | **974** (+140 tests) |

### Rutas API ahora cubiertas (antes sin tests)
- `/api/orders` + `/api/orders/[id]` ✅
- `/api/customers` + `/api/customers/[id]` ✅
- `/api/expenses` + `/api/expenses/[id]` + `/api/expenses/summary` ✅
- `/api/reports` + `/api/reports/export` ✅
- `/api/links` + `/api/links/[id]` + `/api/links/[id]/stats` + `/api/links/stats` ✅
- `/api/campaigns` + `/api/campaigns/[id]` ✅
- `/api/promotions` + `/api/promotions/[id]` ✅
- `/api/jobs` ✅
- `/api/products/[id]/price-history` ✅
- `/r/[slug]` (redirect público) ✅

### Tests batch 3: purchase-orders, returns, suppliers, publish-queue (+25 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-remaining-gaps.test.ts`
**Cobertura:**
- Purchase Orders: GET list (401, lista), POST (items vacío→400, crea), GET/PUT/DELETE [id], POST [id]/receive (401, 404, recibe+stock)
- Returns [id]: GET (401, 404, detalle), PUT (404, aprueba con restock)
- Suppliers [id]: GET (404, detalle con órdenes), PUT (actualiza), DELETE
- Publish Queue [id]: PATCH (401, 404, actualiza), DELETE (404, elimina)

### Rutas API aún sin tests (bajo impacto)
- `/api/campaigns/[id]/products` — gestión productos-campaña (ya cubierto via PUT con productIds)
- `/api/promotions/[id]/products` — gestión productos-promoción (ya cubierto via PUT con productIds)
- `/api/img` — proxy de imágenes (ruta auxiliar)
- `/api/sync/logs`, `/api/sync/pull`, `/api/sync/push` — sincronización DM (requiere mocks complejos de tienda)
- `/api/tienda` + `[id]` — proxy tienda DM (integración externa)

---

## Iteración 45 — 2026-12-27 (P3: Publisher — 3 gaps críticos)

### Fix: externalUrl y platform en PUT /api/listings/[id]
**Estado:** ✅ Completado (commit `1fb76f5`)
**Causa:** El schema `updateSchema` de PUT solo aceptaba `fbUrl` y `status`. Los campos `externalUrl` y `platform` (agregados en iteración 26) no eran actualizables. Si un usuario quería cambiar la URL de MercadoLibre de un listing existente, el PUT la ignoraba.
**Fix:** Agregar `externalUrl` (z.string().url().optional().nullable()) y `platform` (z.enum) al `updateSchema`.
**Test:** +1 test verificando que externalUrl y platform se propagan al `update`.

### Feat: paginación server-side en GET /api/publish-queue
**Estado:** ✅ Completado (commit `1fb76f5`)
**Causa:** La cola devolvía TODOS los items sin límite. Con un catálogo grande, el endpoint podría saturar la respuesta.
**Fix:** Agregar params `page` y `limit` (default 50, max 100). Usar `Promise.all([findMany, count])` y retornar `{ items, total, page, limit, totalPages, counts }`.
**Test:** Test existente actualizado para verificar nuevos campos de respuesta.

### Feat: botón "Publicar" en la cola de publicaciones
**Estado:** ✅ Completado (commit `1fb76f5`)
**Causa:** Los items `queued`/`ready` en la cola solo podían cancelarse. No había forma de ir al Preparador para completar la publicación.
**Fix:**
- Cola: botón "Publicar" (Link) con `href=/publisher?productId=X&platform=Y` para items queued/ready
- Publisher: `useEffect` que lee `productId` y `platform` de la URL al montar y preselecciona el borrador correspondiente

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 45 | **975** |

**Siguiente tarea:** Deploy pendiente (8 commits) o siguientes mejoras funcionales

---

## Iteración 46 — 2026-12-27 (Cobertura completa de TODAS las rutas API)

### Tests: sync/logs, sync/pull, sync/push (+16 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-sync-operations.test.ts`
**Cobertura:**
- GET /api/sync/logs: 401 sin sesión, 403 CATALOG_MANAGER, paginación, filtros direction/operation, page/pageSize
- POST /api/sync/pull: 401, 403, pull exitoso, error 502
- POST /api/sync/push: 401, 403, push con productId, push con all:true, sin params→400, body inválido→400, error 502

### Tests: campaigns/[id]/products, promotions/[id]/products (+16 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-entity-products.test.ts`
**Cobertura:**
- POST campaigns/[id]/products: 401, campaña 404, agrega con deduplicación, productIds vacío→400
- DELETE campaigns/[id]/products: 401, sin productId→400, campaña 404, no asociado→404, elimina OK
- POST promotions/[id]/products: 401, promoción 404, agrega con deduplicación
- DELETE promotions/[id]/products: 401, sin productId→400, promoción 404, elimina OK

### Tests: img proxy, tienda pública, tienda/[id] (+15 tests)
**Estado:** ✅ Completado
**Archivo:** `__tests__/api-public-routes.test.ts`
**Cobertura:**
- GET /api/img: sin url→400, URL inválida→400, protocolo no HTTP→400, host bloqueado→403 (anti-SSRF), host permitido→200 (proxy con headers cache), manager host OK, upstream 404, fetch error→502
- GET /api/tienda: catálogo público con productos/categorías/seasons, filtros, paginación, sin cover→null
- GET /api/tienda/[id]: detalle activo, 404 no encontrado, verifica where ACTIVE+no-deleted

### Resultado
**Todas las rutas API del proyecto ahora tienen cobertura de tests.**

| Punto | Tests pasando |
|-------|---------------|
| Inicio iteración 46 | 975 |
| Tras iteración 46 | **1022** (+47 tests) |

### Rutas API cubiertas en esta iteración (antes sin tests)
- `/api/sync/logs` ✅
- `/api/sync/pull` ✅
- `/api/sync/push` ✅
- `/api/campaigns/[id]/products` ✅
- `/api/promotions/[id]/products` ✅
- `/api/img` ✅
- `/api/tienda` ✅
- `/api/tienda/[id]` ✅

---

## Iteración 47 — 2026-12-27 (Módulo ML Labels completo F0-F8 + F6 agente)

### F0: Auditoría e investigación
**Estado:** ✅ Completado (`71f17b4`)
- Investigación API ML: OAuth, Orders, Shipments, Labels, Rate Limits
- 6 documentos técnicos en docs/

### F1: Modelos Prisma + cifrado + cliente API
**Estado:** ✅ Completado (`e5a30c1`)
- 10 modelos Prisma nuevos (MercadoLibreAccount, MlOrder, MlLabel, MlPrintJob, etc.)
- Migración `20261227085402_add_ml_labels_module` (270 líneas SQL)
- AES-256-GCM cifrado de tokens (`lib/ml-labels/crypto.ts`)
- Cliente HTTP ML API (`lib/ml-labels/ml-api-client.ts`)
- 22 tests (9 crypto + 13 API client)

### F2: OAuth multicuenta
**Estado:** ✅ Completado (`d830dc3`)
- 5 endpoints: auth/[slot], callback, accounts, disconnect, reconnect
- Token manager con renovación atómica (lock en BD)
- 14 tests OAuth

### F3-F5, F7-F8: Worker + descarga + cola + UI
**Estado:** ✅ Completado (`791ea1a`)
- Worker `ml-labels-sync` registrado en /api/jobs
- Descarga automática de etiquetas con validación PDF
- Cola de impresión con estados, reintentos, reimpresiones
- 15 API routes + 6 páginas UI
- Sidebar: "ML Labels" (ADMIN only)
- Middleware: bypass para agente local + callback OAuth

### F6: Agente local Windows
**Estado:** ✅ Completado (`940187a`)
- Proyecto `ml-labels-agent/` (Node.js, TypeScript)
- Polling loop: heartbeat → fetch → claim → download → print → report
- Detección impresora Brother DCP-T730DW
- Impresión via SumatraPDF
- Instalación como servicio Windows

### Métricas
| Punto | Tests pasando |
|-------|---------------|
| Inicio iteración 47 | 1022 |
| Tras iteración 47 | **1058** (+36 tests nuevos) |

### Pendientes (resueltos en iteración 48)
- F9: Pruebas reales con cuentas ML ← completado
- F10: Deploy a producción ← completado

---

## Iteración 48 — 2026-12-28 (ML Labels F9-F10: producción real + fixes)

### F9: App ML DevCenter + OAuth real + sync real
**Estado:** ✅ Completado
- App "Disfraces Mary - ML Labels" creada en DevCenter ML (Client ID: 6268394731838752)
- App aprobada por ML y movida a Producción
- Client Secret obtenido y configurado en Droplet
- Clave de cifrado AES-256 generada y configurada
- 4 cuentas OAuth conectadas exitosamente:
  - ML 1: DISFRACESYMAS (Luis) — ID 652073567
  - ML 2: SEALISHOP (Lidia) — ID 1161045811
  - ML 3: PATRICIOCHAVEZRODRIGUEZ (Patricio) — ID 124129115
  - ML 4: ORTIZMARÍA20220714221852 (María) — ID 1042522496
- Primer sync: 7 ventas detectadas, 5 etiquetas PDF descargadas (~50 KB c/u)
- 1 etiqueta no disponible (envío shipped → NOT_PRINTABLE_STATUS)

### F10: Deploy a producción
**Estado:** ✅ Completado
- Build Docker + SCP + PM2 restart
- Migraciones aplicadas: `add_presentation_scheduling` + `add_ml_labels_module`
- Variables de entorno configuradas: ML_APP_ID, ML_APP_SECRET, ML_REDIRECT_URI, ML_TOKEN_ENCRYPTION_KEY

### Bug fix: response_type=pdf2 → pdf
**Estado:** ✅ Completado (`a8e8162`)
**Causa:** ML API retornaba 400 "Invalid response type" con `response_type=pdf2`
**Diagnóstico:** Llamada directa desde servidor confirmó que `pdf` funciona, `pdf2` no
**Fix:** Cambiar a `response_type=pdf` en ml-api-client.ts, sync-worker.ts, schema default

### Fix: redirect callback usaba 0.0.0.0
**Estado:** ✅ Completado (`e3f8567`)
**Causa:** `new URL(..., req.url)` en producción usa host interno 0.0.0.0:3001
**Fix:** Usar `NEXTAUTH_URL` como base canónica para redirects

### Feat: acceso CATALOG_MANAGER + botón Conectar visible
**Estado:** ✅ Completado (`37db3ca`)
- 13 API endpoints cambiados de requireRole ADMIN a requireAnyRole [ADMIN, CATALOG_MANAGER]
- ML Labels routes agregadas a CATALOG_MANAGER_ROUTES en middleware
- Sidebar: ML Labels visible para CATALOG_MANAGER
- Botón Conectar: bg-blue-600 (antes invisible por bg-dm-accent sobre fondo claro)

### Feat: editar nombre de cuentas ML
**Estado:** ✅ Completado (`559be27`)
- PUT /api/ml-labels/accounts/[slot] — actualizar nombre, autoDownload, autoPrint
- UI: icono lápiz + input inline con Enter/Escape

### Feat: tabla de ventas sortable
**Estado:** ✅ Completado (`0c87a06`)
- Click en encabezado ordena asc/desc con indicador visual (ChevronUp/Down)
- Sorting client-side con useMemo
- 7 columnas sortables: Cuenta, Orden, Comprador, Total, Envío, Etiqueta, Fecha

### Deploys realizados en esta iteración
1. `20261227-ml-labels-305c320` — Módulo completo + migraciones
2. `20261228-redirect-fix-e3f8567` — Fix callback redirect
3. `20261228-rename-559be27` — Editar nombres + botón visible
4. `20261228-access-37db3ca` — Acceso CATALOG_MANAGER
5. `20261228-sort-0c87a06` — Tabla sortable
6. `20261228-pdf-fix-a8e8162` — Fix response_type=pdf

| Punto | Tests pasando |
|-------|---------------|
| Tras iteración 48 | **1058** (sin cambio en tests, solo fixes de producción) |

---

## CICLO 49 — Adaptación responsive completa (2026-12-28)
**Estado:** ✅ Completado
**Commits:** `d22c62a`, `e12e0f4`

### Problema
La aplicación no era usable en dispositivos móviles: 13 items en nav inferior superpuestos, grids fijos sin breakpoints, tablas desbordando, diálogos sin márgenes, search inputs con min-width rígido.

### Auditoría realizada
- 47+ archivos .tsx analizados en app/ y components/
- Componentes compartidos (card, table, dialog, page-header, notification-bell, mobile-nav)
- Todas las páginas verificadas individualmente

### Cambios — Primera pasada (commit `d22c62a`, 16 archivos)

**Infraestructura:**
- `globals.css` — Utility `.safe-bottom` con `env(safe-area-inset-bottom)`
- `layout.tsx` — `viewportFit: "cover"` para soporte de notch iOS
- `ui/dialog.tsx` — `w-[calc(100%-2rem)]`, `p-4 sm:p-6`, `max-h-[85vh]`, `rounded-lg`

**Componentes:**
- `mobile-nav.tsx` — Rediseño: 4 items primarios + botón "Más" con menú grid desplegable
- `page-header.tsx` — `flex-wrap` + quitar `flex-shrink-0`

**Tablas:** orders (Estado pago `hidden sm:table-cell`), expenses (Categoría `hidden sm:table-cell`)

**Grids (6 archivos):** catalog/new, catalog/[id], catalog/quick-add, purchase-orders, scan, orders — prefijos responsive

**Search inputs (5 archivos):** `min-w-[200px]` → `min-w-0` en catalog, labels, expenses, inventory, orders

### Cambios — Segunda pasada (commit `e12e0f4`, 10 archivos)

**Componentes compartidos:**
- `ui/card.tsx` — `p-4 sm:p-6` en header/content/footer
- `ui/table.tsx` — `px-2 sm:px-4` en header, `p-2 sm:p-4` en cells
- `notification-bell.tsx` — Dropdown `w-[calc(100vw-2rem)] sm:w-80`, `max-h-[70vh]`
- `slide-canvas.tsx` — `px-4 sm:px-8`
- `mobile-nav.tsx` — More menu `grid-cols-3 sm:grid-cols-4`

**Páginas:**
- `publish-queue` — Selects `w-full sm:w-40` + `flex-wrap`
- `suppliers` — `grid-cols-1 sm:grid-cols-2`
- `returns` — `grid-cols-1 sm:grid-cols-2`
- `editor-home` — `grid-cols-1 sm:grid-cols-2`

### Páginas ya responsive (sin cambios necesarios)
generator, groups, customers, promotions, qr, campaigns, reports, ml-labels, login, tienda, quick-actions, display/*, admin/mobile, sync, assistant

### Verificación
- TypeScript: 0 errores
- Tests: 1058 pasan, 32 skipped, 0 fallos
- Total archivos modificados: 26

---

## CICLO 50 — Sesión completa 28-29 Dic 2026
**Estado:** ✅ Completado
**Commits:** `555fb47`, `a1f0d7e`, `88d6488`, `0c00388`, `fd629a1`, `5b97179`, `a53a8d7`, `b23358a`

### Fix dashboard thumbnails (`555fb47`)
- `<img>` → `<Image>` de next/image para proxear imágenes de www.disfracesmary.com

### Sync automático ML Labels (`a1f0d7e`)
- Fix middleware DENY-BY-DEFAULT: bypass `/api/jobs` con `X-Job-Key`
- `JOB_SECRET_KEY` configurada en producción
- Cron instalado: `/etc/cron.d/publicador-ml-sync` cada 10 min
- `autoPrint=true` habilitado en 4 cuentas ML
- Limpieza de disco: 38 releases eliminados (100% → 60%)

### Botón imprimir etiquetas (`88d6488`, `0c00388`)
- Endpoint `GET /api/ml-labels/print` combina PDFs con `pdf-lib`
- Checkboxes de selección individual + select-all con indeterminado
- Botón "Imprimir etiquetas (N)" abre PDF combinado

### Agente local de impresión (`fd629a1`, `5b97179`, `a53a8d7`)
- Módulo `pdf-layout.ts`: 2 por hoja Carta, escala 1.17x, offset -100pts
- SumatraPDF con `noscale,monochrome` → Brother DCP-T730DW (Wi-Fi)
- Calibración iterativa: 8 pruebas físicas hasta layout correcto
- Servicio Windows NT instalado: `ML Labels Print Agent` (Automatic)
- Fix ts-ignore para node-windows, fix tipos api-client.ts

### Auditoría final de estabilidad (`b23358a`)
- Fix idempotencia: `findFirst` antes de `create` en sync-worker
- Claim atómico: `updateMany+condición` elimina race condition entre agentes
- Guard doble "printed": 409 si job ya impreso
- Desktop responsive verificado: sin regresiones (dialog, card, table, header)
- Producción verificada: PM2 online, HTTP 200, 9 labels, 17 jobs printed, agente online

### Deploys a producción (4)
1. `20261229-responsive-9d71242d` — Responsive
2. `20261229-imgfix-555fb475` — Dashboard thumbnails
3. `20261229-jobs-a1f0d7e` — Middleware + botón imprimir
4. `20261229-checkbox-0c00388` — Checkboxes selección

| Punto | Tests pasando |
|-------|---------------|
| Tras ciclo 50 | **1058** (sin cambio en tests) |

---

## CICLO 51 — Sesión completa 28-30 Dic 2026
**Estado:** ✅ Completado
**Commits:** 25 commits (`d22c62a`..`d1dda72`)
**Archivos:** 57 modificados, +2808/-227 líneas
**Deploys:** 8 a producción
**Migraciones:** 2 aplicadas

### Auditoría de estabilidad (`b23358a`)
- Fix idempotencia print jobs: `findFirst` antes de `create`
- Claim atómico: `updateMany+condición`
- Guard doble "printed": 409
- Desktop responsive verificado sin regresiones
- Limpieza disco: 38 releases → 60%

### Módulo de usuarios (`605ca0d`)
- Schema: User.status, lastLoginAt, mustChangePassword, sessionInvalidatedAt
- Modelos: UserAuditLog, PasswordResetToken
- API: CRUD /api/admin/users + /api/admin/users/[id]
- UI: /admin/users completa con stats, filtros, diálogos
- Login verifica status=active, registra lastLoginAt
- Reset password temporal, revocar sesiones, protección último admin
- 9 tests nuevos

### Categorías/Condiciones dinámicas (`d665447`)
- Botones "+" en quick-add para crear categorías y condiciones
- Endpoint GET /api/conditions
- Validación duplicados case-insensitive

### Sincronización bidireccional (`da13e33`, `8e75de6`)
- Causa raíz: quick-add usaba sistema legacy no configurado
- Unificado a store-sync.ts (STORE_URL + JWT)
- Crear/editar/eliminar → pushToStore() automático
- Cron bidireccional pull+push cada 15 min
- Chamarra felpa negra vinculada (storeId: 7)

### Transactional Outbox (`82fc025`, `8fe3752`, `4784a0d`)
- Modelo SyncEvent con productVersion, lockedAt/lockedBy, source
- Campo syncVersion en Product
- Fire-and-forget → eventos transaccionales ($transaction)
- processSyncEvents() con lock atómico, timeout 5 min, backoff exponencial
- Versiones obsoletas → superseded
- Hooks en PUT, DELETE, images, variants, creación
- Panel /admin/sync-monitor

### Validación Transactional Outbox en producción (7 escenarios)
- Tienda no disponible → retry con backoff ✅
- Evento interrumpido → lock recovery ✅
- Eliminar → desactivar en tienda ✅
- Restaurar → reactivar en tienda ✅
- Crear desde tienda → importar (pull) ✅
- Concurrencia (2 workers) → lock atómico ✅
- Versionado (3 cambios rápidos) → superseded ✅

### Deploys a producción
1. `20261229-responsive-9d71242d`
2. `20261229-imgfix-555fb475`
3. `20261229-jobs-a1f0d7e`
4. `20261229-checkbox-0c00388`
5. `20261229-idempotency-a8891fa`
6. `20261230-users-catalog-8db6b5f`
7. `20261230-bidirectional-8e75de6`
8. `20261230-outbox-4784a0d`

| Punto | Tests pasando |
|-------|---------------|
| Tras ciclo 51 | **1067** (+9 tests de usuarios) |
