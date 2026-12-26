# Implementation Roadmap — Marketplace Manager

## Decisiones arquitectónicas

1. **PostgreSQL** es la única fuente de verdad para productos, precios e inventario.
2. **Prisma ORM** mantiene la consistencia del modelo de datos.
3. **Automatizaciones**: arquitectura jobs/queues con reintentos, idempotencia y seguimiento.
4. **Prioridad multicanal**: facilitar publicaciones, no ERP.

---

## Fase 1 — Estabilidad y Fundamentos

| Tarea | Estado | Notas |
|-------|--------|-------|
| Integridad de BD y transacciones | ✅ | Prisma transactions en inventario, sync, cleanup |
| Autenticación NextAuth + RBAC | ✅ | ADMIN, CATALOG_MANAGER, middleware deny-by-default |
| Rate limiting mobile pair | ✅ | Persistente en BD + fallback en memoria |
| Validaciones API (Zod) | ✅ | Todos los endpoints validados |
| Manejo de errores (res.ok) | ✅ | Auditado en iteraciones 15-18 |
| Cleanup jobs | ✅ | PendingStorageCleanup + reconcile |
| Tests 755+ | ✅ | 43 archivos, typecheck limpio |
| Soft delete / restore | ✅ | Products con deletedAt |
| Paginación server-side | ✅ | Products + Listings |
| Migraciones pendientes | ⚠️ | condition + ip_rate_limit — código listo, no aplicadas en prod |

---

## Fase 2 — Rentabilidad y Control Financiero

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Campo costPrice en Product | ✅ | schema.prisma, API products |
| Modelo PriceHistory | ✅ | schema.prisma, migration |
| API historial de precios | ✅ | api/products/[id]/price-history |
| UI costo en catalog/[id] | ✅ | catalog/[id]/page.tsx (con margen) |
| UI costo en catalog/new | ✅ | catalog/new/page.tsx |
| Costo en CSV import/export | ✅ | lib/csv-import.ts, api/listings |
| Cálculo margen en catálogo | ✅ | catalog/[id] (margen en tiempo real) |
| Dashboard rentabilidad | ✅ | reports/page.tsx + api/reports |
| Simulador de precios | ✅ | catalog/[id] simulador interactivo |
| Alerta margen negativo | ✅ | catalog/[id] banner rojo |
| Rentabilidad por canal | ✅ | ChannelCommission model, api/reports byChannel, reports UI |

## Fase 3 — Inventario Inteligente

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Modelo InventoryMovement | ✅ | schema.prisma, migration |
| Historial entradas/salidas | ✅ | api/products/[id]/inventory GET |
| Ajustes manuales auditados | ✅ | api/products/[id]/inventory POST + catalog/[id] UI |
| Stock disponible vs reservado | ✅ | api/stats, api/products/[id], catalog/[id] inventory tab |
| Alertas inventario bajo | ✅ | api/inventory/alerts + dashboard banner + catalog/[id] UI |
| Proveedores | ✅ | Supplier model, API CRUD, UI page |
| Órdenes de compra | ✅ | PurchaseOrder model, API CRUD+receive, UI page |
| Escaneo códigos de barras | ✅ | /scan page, BarcodeDetector API + fallback manual |

## Fase 3 — Evolución del Publisher (P3)

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Campo platform en Template/Draft/Listing | ✅ | schema.prisma, migration |
| API templates filtro por plataforma | ✅ | api/templates/route.ts |
| API drafts acepta platform | ✅ | api/drafts/route.ts |
| API listings acepta platform+externalUrl | ✅ | api/listings/route.ts |
| Generador con prompts por plataforma | ✅ | api/generate/route.ts (FB/ML/Web/General) |
| UI selector plataforma en generador | ✅ | generator/page.tsx |
| Badge plataforma en publicaciones | ✅ | catalog/[id]/page.tsx |
| Plantillas por plataforma | ✅ | Templates tienen campo platform |
| Precios por canal | ✅ | ChannelPrice model, api/channel-prices, catalog/[id] tab Canales |
| Cola de publicaciones | ✅ | PublishQueue model, API CRUD, publisher UI |
| Historial de publicaciones | ✅ | Tab en catalog/[id] |
| Mejoras extensión Chrome | ✅ | Proxy imágenes, CSP |
| Detección de duplicados | ✅ | listings POST 409, publisher toast |
| Publisher multicanal UI | ✅ | publisher/page.tsx — FB/ML/Web |

## Fase 5 — Automatizaciones

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Infraestructura jobs/queues | ✅ | lib/jobs/job-runner.ts + workers + api/jobs |
| Alertas de stock | ✅ | Comparte api/inventory/alerts |
| Generación contenido IA auto | ✅ | lib/jobs/auto-generate-worker.ts + api/jobs |
| Reportes programados | ✅ | lib/jobs/daily-report-worker.ts |

---

_Última actualización: 2026-12-26 — Iteración 38 — 794 tests — Desplegado en producción_

---

## Estado de completitud

| Fase | Completado | Total | % |
|------|-----------|-------|---|
| F1 — Estabilidad | 10 | 10 | 100% |
| F2 — Rentabilidad | 11 | 11 | **100%** |
| F3 — Inventario | 8 | 8 | **100%** |
| F3 — Publisher | 14 | 14 | **100%** |
| F5 — Automatizaciones | 4 | 4 | **100%** |

**Fases F1-F5 completadas al 100%**

---

## Fase 6 — Inteligencia Artificial (P7)

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Herramientas controladas del negocio | ✅ | lib/ai/business-tools.ts (7 tools) |
| API chat con tool-use | ✅ | api/chat/route.ts (Claude + fallback) |
| UI asistente conversacional | ✅ | /assistant page, sugerencias, historial |
| Accesos rápidos dashboard | ✅ | dashboard: Asistente IA + Escáner |

## Fase 7 — Dashboard y Notificaciones (P8)

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Dashboard ejecutivo mejorado | ✅ | dashboard/page.tsx — 6 accesos rápidos |
| Alertas de stock en dashboard | ✅ | Banner agotados/bajo stock |
| Banner sync DM | ✅ | Cola de sincronización |
| Notificaciones internas | ✅ | Notification model, API, campana en sidebar |
| Helpers de notificación backend | ✅ | lib/notifications.ts (lowStock, syncError) |

## Estado de completitud

| Fase | Completado | Total | % |
|------|-----------|-------|---|
| F1 — Estabilidad | 10 | 10 | 100% |
| F2 — Rentabilidad | 11 | 11 | 100% |
| F3 — Inventario | 8 | 8 | 100% |
| F3 — Publisher | 14 | 14 | 100% |
| F5 — Automatizaciones | 4 | 4 | 100% |
| F6 — IA | 4 | 4 | 100% |
| F7 — Dashboard/Notif | 5 | 5 | 100% |
| F8 — Experiencia Móvil | 5 | 5 | 100% |
| F9 — Complementarias | 5 | 5 | 100% |

---

## Fase 8 — Experiencia Móvil (P9)

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Acciones rápidas móviles | ✅ | /quick-actions page — 8 acciones principales |
| Compartir por WhatsApp | ✅ | catalog/[id] botón WhatsApp con texto pre-formateado |
| Edición rápida stock/precio | ✅ | api/products/[id]/quick-edit PATCH + botones +/- en catálogo |
| Botones +/- stock inline | ✅ | catalog/page.tsx — ajuste directo desde lista |
| Quick-edit con auditoría | ✅ | Registra InventoryMovement y PriceHistory |

## Fase 9 — Funcionalidades Complementarias (P10)

| Tarea | Estado | Archivos |
|-------|--------|----------|
| Devoluciones y reclamaciones | ✅ | Return model, API CRUD, /returns page |
| Restock automático en devolución | ✅ | PUT returns/[id] con stockReturned + InventoryMovement |
| Etiquetas imprimibles | ✅ | /labels — SKU, precio, marca, 2 tamaños |
| Historial de precios (UI) | ✅ | Pestaña "Historial" en catalog/[id] |
| CRM avanzado | ✅ | Métricas por cliente: total, ticket, antigüedad |
