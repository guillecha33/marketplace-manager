# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-28
- **Branch:** `main`
- **Último commit:** `e12e0f4` (feat: responsive segunda pasada)
- **Tests:** 1058 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` operativo

## Adaptación responsive — COMPLETADA (2 commits)

### Commit 1: `d22c62a` — Primera pasada (16 archivos)
- Mobile-nav rediseñado: 4 items + menú "Más" desplegable
- Dialog base: márgenes móviles, max-height, rounded
- Grids responsive en 6 páginas (catalog/*, purchase-orders, scan, orders)
- Tablas: columnas secundarias ocultas en mobile (orders, expenses)
- Search inputs: `min-w-0` en 5 páginas
- Layout: `viewportFit: "cover"` para notch iOS
- CSS: utility `.safe-bottom`

### Commit 2: `e12e0f4` — Segunda pasada (10 archivos)
- Card: padding responsive `p-4 sm:p-6`
- Table: cell padding responsive `p-2 sm:p-4`
- Notification-bell: dropdown responsive `w-[calc(100vw-2rem)] sm:w-80`
- Slide-canvas: padding responsive
- Publish-queue: selects full-width en mobile
- Suppliers, returns, editor-home: grids `grid-cols-1 sm:grid-cols-2`
- Mobile-nav more menu: `grid-cols-3 sm:grid-cols-4`
- Page-header: quitar flex-shrink-0 que bloqueaba wrap

### Páginas verificadas sin cambios necesarios
generator, groups, customers, promotions, qr, campaigns, reports, ml-labels, login, tienda, quick-actions, display/*, admin/mobile, sync, assistant

### Total: 26 archivos modificados en la auditoría responsive

## Módulo ML Labels — OPERATIVO EN PRODUCCIÓN

| Fase | Estado |
|------|--------|
| F0–F10 | ✅ Todas completadas |

### Cuentas ML conectadas (4/4)
| Slot | Nombre | Vendedor ML | ID |
|------|--------|-------------|-----|
| ML 1 | Chrome - Luis | DISFRACESYMAS | 652073567 |
| ML 2 | Firefox - Lidia | SEALISHOP | 1161045811 |
| ML 3 | Brave - Patricio | PATRICIOCHAVEZRODRIGUEZ | 124129115 |
| ML 4 | Chrome - MARIA | ORTIZMARÍA20220714221852 | 1042522496 |

### Pendientes ML Labels
- Agente local Windows: pendiente instalación en PC con Brother DCP-T730DW
- Procesamiento PDF 2-up: pendiente implementar layout para impresión
- Cron automático: pendiente configurar sync cada 10 min

## Pendientes generales

- Deploy de cambios responsive a producción (2 commits: `d22c62a`, `e12e0f4`)
- Verificar responsive en dispositivos reales (iPhone, Android)
- Pruebas Playwright responsive (opcional, mencionado en tarea)

## Para retomar

```bash
cd marketplace-manager/apps/web
git status
pnpm test                           # 1058+ tests
npx tsc --noEmit --pretty false     # 0 errores
```
