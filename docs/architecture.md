# Arquitectura — Marketplace Manager

## Visión general

Marketplace Manager es una aplicación Next.js 15 (App Router) que centraliza la operación comercial de Disfraces Mary. No es un ERP completo — su prioridad es **facilitar publicaciones multicanal** y dar visibilidad del negocio.

## Diagrama de componentes

```
┌─────────────────────────────────────────────────────────────┐
│                    Next.js 15 App Router                    │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌───────────┐  │
│  │ Catálogo │  │Publisher │  │Inventario│  │ Dashboard │  │
│  │ (CRUD)   │  │(multicanal│  │(movs,    │  │(stats,    │  │
│  │          │  │ cola, gen)│  │ alertas) │  │ reportes) │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └─────┬─────┘  │
│       └──────────────┴─────────────┴──────────────┘        │
│                           │                                 │
│  ┌──────────┐  ┌──────────┴──────────┐  ┌───────────────┐  │
│  │ Comercio │  │   API Layer (39)    │  │   Asistente   │  │
│  │(pedidos, │  │  Zod + requireAuth  │  │   IA (Claude  │  │
│  │ gastos,  │  │  DENY-BY-DEFAULT    │  │   Haiku 4.5)  │  │
│  │ clientes)│  └──────────┬──────────┘  └───────────────┘  │
│  └──────────┘             │                                 │
│       ┌───────────────────┼───────────────────┐             │
│       ▼                   ▼                   ▼             │
│  ┌─────────┐    ┌──────────────┐    ┌──────────────┐       │
│  │ Prisma  │    │  Middleware   │    │   Workers    │       │
│  │  ORM    │    │ (NextAuth +  │    │ (job-runner  │       │
│  │ 39 models│   │  RBAC)       │    │  4 workers)  │       │
│  └────┬────┘    └──────────────┘    └──────────────┘       │
│       │                                                     │
└───────┼─────────────────────────────────────────────────────┘
        ▼
┌───────────────┐
│ PostgreSQL 16 │
│  (fuente de   │
│   verdad)     │
└───────────────┘
```

## Clientes externos

```
                 ┌────────────────┐
                 │  Browser (Web) │  NextAuth session
                 └───────┬────────┘
                         │
┌────────────────┐       │       ┌────────────────────┐
│  APK Android   │───────┼───────│  Chrome Extension  │
│  Bearer token  │       │       │  (MV3, session)    │
└────────────────┘       │       └────────────────────┘
                         │
┌────────────────┐       │       ┌────────────────────┐
│  TV Display    │───────┼───────│  disfracesmary.com  │
│  Device token  │       │       │  X-Sync-Key         │
└────────────────┘       │       └────────────────────┘
                    ┌────┴────┐
                    │ Next.js │
                    │  API    │
                    └─────────┘
```

## Módulos funcionales

| Módulo | Páginas | APIs | Estado |
|--------|---------|------|--------|
| Catálogo | `/catalog`, `/catalog/[id]`, `/catalog/new` | products, categories, seasons | Completo |
| Publisher | `/publisher`, `/publish-queue`, `/generator` | drafts, templates, generate, listings, publish-queue | Completo |
| Inventario | `/inventory`, `/scan`, `/suppliers`, `/purchase-orders` | listings, inventory, alerts, suppliers, purchase-orders | Completo |
| Comercio | `/orders`, `/customers`, `/expenses`, `/returns` | orders, customers, expenses, returns | Completo |
| Marketing | `/campaigns`, `/promotions`, `/qr` | campaigns, promotions, links | Completo |
| Reportes | `/reports` | reports, stats | Completo |
| TV Showcase | `/showcase` | showcase/slides, showcase/publish, showcase/devices | Completo |
| IA | `/assistant` | chat | Completo |
| Mobile | (APK) | mobile/products, mobile/pair, mobile/categories, mobile/seasons | Completo |
| Admin | (sidebar) | admin/mobile, admin/storage-cleanup, jobs, notifications | Completo |
| Sync | `/sync` | sync/pull, sync/push, sync/status, sync/logs | Completo |
| Editor | `/editor` | editor/products | Completo |
| Links/QR | `/qr` | links, r/[slug] | Completo |
| Labels | `/labels` | (client-side) | Completo |
| Quick Actions | `/quick-actions` | products/[id]/quick-edit | Completo |

## Decisiones técnicas clave

1. **No hay APIs de publicación automática.** El publisher asiste al usuario generando contenido y preparando datos. El usuario pega/publica manualmente en cada plataforma.

2. **El publish-queue worker solo marca items como "ready".** No hace publicación real. Preparado para cuando haya APIs oficiales.

3. **La sync con WooCommerce usa JWT.** Token almacenado en `.env.production` como `DISFRACES_MARY_JWT`. Pull importa de la tienda, push envía al e-commerce.

4. **Storage dual.** Local en desarrollo (`/uploads/`), DigitalOcean Spaces en producción. Driver configurable via `STORAGE_DRIVER`.

5. **Soft delete en productos.** `deletedAt` permite restauración. CATALOG_MANAGER solo puede soft delete; ADMIN puede hard delete.

6. **Inventario con trazabilidad.** Todo cambio de stock genera un `InventoryMovement` con tipo, razón, stock anterior/nuevo.

7. **Precios por canal.** `ChannelPrice` permite precio diferente por plataforma. `ChannelCommission` almacena comisiones globales por plataforma.
