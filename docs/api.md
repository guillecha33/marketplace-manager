# API Routes — Mapa completo

**Base:** `marketplace-manager/apps/web/app/api/` — 39 directorios.
**Auth:** `requireAuth()` de `lib/api-auth.ts`. Validación: Zod.
**CM** = CATALOG_MANAGER.

## Catálogo

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET/POST | `/api/products` | ADMIN, CM | Paginación (limit/offset/page), filtros: search, category, status, season, condition |
| GET/PUT/DELETE | `/api/products/[id]` | ADMIN, CM | PUT registra PriceHistory + InventoryMovement. DELETE: soft (CM) o hard (ADMIN) |
| GET | `/api/products/export` | ADMIN, CM | CSV completo del catálogo |
| GET/POST/PUT/DELETE | `/api/products/[id]/images` | ADMIN, CM | CRUD con reorder, promueve cover al eliminar |
| POST/DELETE | `/api/products/[id]/variants` | ADMIN, CM | Variantes talla/color |
| GET | `/api/products/[id]/price-history` | ADMIN, CM | Historial de precios paginado |
| GET/POST | `/api/products/[id]/inventory` | ADMIN, CM | Movimientos + ajuste stock (transacción atómica) |
| PATCH | `/api/products/[id]/quick-edit` | ADMIN, CM | Stock/precio rápido con auditoría |
| PATCH | `/api/products/[id]/sync-stock` | Sync key | M2M sync de stock |
| GET | `/api/categories` | ADMIN, CM | Lista distinct de categorías |
| GET | `/api/seasons` | ADMIN, CM | Lista distinct de temporadas |

## Publicaciones

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET/POST | `/api/listings` | ADMIN, CM | POST detecta duplicados (409). platform + externalUrl |
| GET/PUT/DELETE | `/api/listings/[id]` | ADMIN, CM(GET/PUT) | PUT acepta fbUrl, externalUrl, platform, status |
| POST | `/api/listings/[id]/share` | ADMIN, CM | Compartir a grupo Facebook |
| GET/POST | `/api/drafts` | ADMIN, CM | Borradores de contenido |
| GET/DELETE | `/api/drafts/[id]` | ADMIN, CM | |
| GET/POST | `/api/templates` | ADMIN, CM | GET filtra por ?platform= |
| DELETE | `/api/templates/[id]` | ADMIN, CM | |
| POST | `/api/generate` | ADMIN, CM | Genera con Claude Haiku por plataforma + fallback |
| GET/POST | `/api/publish-queue` | ADMIN, CM | Paginación (page/limit). POST detecta duplicados (409) |
| PATCH/DELETE | `/api/publish-queue/[id]` | ADMIN, CM | |

## Grupos, Multicanal

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET/POST | `/api/groups` | ADMIN, CM | Grupos de Facebook |
| GET/PUT/DELETE | `/api/groups/[id]` | ADMIN, CM | |
| GET/POST | `/api/channel-prices` | ADMIN, CM | Upsert por productId+platform |
| GET | `/api/channel-commissions` | ADMIN, CM | |
| PUT | `/api/channel-commissions` | ADMIN | Solo ADMIN puede modificar comisiones |

## Comercio

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET/POST | `/api/orders` | ADMIN | Paginación, filtros: status, paymentStatus, search |
| GET/PUT/DELETE | `/api/orders/[id]` | ADMIN | DELETE solo pending/cancelled |
| GET/POST | `/api/customers` | ADMIN | CRM: totalSpent, ticketAvg, returnsCount |
| GET/PUT | `/api/customers/[id]` | ADMIN | Métricas enriquecidas |
| GET/POST | `/api/expenses` | ADMIN | Filtros: category, dateFrom/dateTo. Incluye resumen |
| GET/PUT/DELETE | `/api/expenses/[id]` | ADMIN | |
| GET | `/api/expenses/summary` | ADMIN | Comparativa con período anterior |
| GET/POST | `/api/returns` | ADMIN, CM | Filtro por status |
| GET/PUT | `/api/returns/[id]` | ADMIN | Aprobar → restock automático |

## Inventario

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET | `/api/inventory/alerts` | ADMIN, CM | Agotados, stock bajo, sin movimiento 30 días |
| GET/POST | `/api/suppliers` | ADMIN | |
| GET/PUT/DELETE | `/api/suppliers/[id]` | ADMIN | |
| GET/POST | `/api/purchase-orders` | ADMIN | |
| GET/PUT/DELETE | `/api/purchase-orders/[id]` | ADMIN | |
| POST | `/api/purchase-orders/[id]/receive` | ADMIN | Actualiza stock + InventoryMovement |

## Marketing, Links, Reportes

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET/POST | `/api/campaigns` | ADMIN | Con productos asociados |
| GET/PUT/DELETE | `/api/campaigns/[id]` | ADMIN | |
| GET/POST | `/api/promotions` | ADMIN | % > 100 → 400. Código duplicado → 409 |
| GET/PUT/DELETE | `/api/promotions/[id]` | ADMIN | |
| GET/POST | `/api/links` | ADMIN, CM | Enlaces cortos con UTM |
| GET/PUT/DELETE | `/api/links/[id]` | ADMIN, CM | |
| GET | `/api/links/[id]/stats` | ADMIN, CM | Stats por enlace |
| GET | `/api/links/stats` | ADMIN, CM | Dashboard stats |
| GET | `/api/reports` | ADMIN | Ventas + rentabilidad + comparativa |
| GET | `/api/reports/export` | ADMIN | CSV |
| GET | `/api/stats` | ADMIN, CM | Stats rápidas del dashboard |

## Sistema

| Método | Ruta | Acceso | Notas |
|--------|------|--------|-------|
| GET | `/api/me` | ADMIN, CM | Perfil actual (id, name, email, role) |
| GET/POST | `/api/notifications` | ADMIN, CM | POST marca leídas |
| POST | `/api/chat` | ADMIN, CM | Asistente IA (11 herramientas) |
| GET | `/api/search` | ADMIN, CM | Busca en productos, clientes, pedidos |
| POST/GET | `/api/jobs` | ADMIN/CRON | Ejecutar/listar workers |
| GET | `/api/img` | ADMIN, CM | Proxy de imágenes |

## Rutas públicas (sin sesión NextAuth)

| Ruta | Auth propia | Descripción |
|------|-------------|-------------|
| `/api/auth/*` | NextAuth | Flujo de login |
| `/api/mobile/*` | Bearer token | APK Android |
| `/api/display/*` | Device token | TV Showcase |
| `/api/sync/*` | X-Sync-Key | Sync DM ↔ Manager |
| `/r/[slug]` | Ninguna | Redirect de enlaces cortos |
| `/api/editor/products` | ADMIN, CM | Editor móvil web |

## Para agregar una ruta nueva

1. Crear handler en `app/api/ruta/route.ts`
2. Usar `requireAuth()` y Zod schema
3. Agregar a `CATALOG_MANAGER_ROUTES` en `middleware.ts` si CM la necesita
4. Crear tests en `__tests__/`
5. Verificar con la suite completa
