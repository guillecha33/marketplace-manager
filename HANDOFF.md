# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-29
- **Branch:** `main`
- **Último commit:** `555fb47` (fix: dashboard thumbnails con next/image)
- **Tests:** 1058 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` — release `20261229-imgfix-555fb475`

## Adaptación responsive — COMPLETADA Y DESPLEGADA

### Deploys realizados (2026-12-29)
1. `20261229-responsive-9d71242d` — Responsive completo (26 archivos)
2. `20261229-imgfix-555fb475` — Fix thumbnails dashboard

### Commit 1: `d22c62a` — Primera pasada responsive (16 archivos)
- Mobile-nav rediseñado: 4 items primarios (Inicio, Catálogo, Pedidos, Inventario) + menú "Más" desplegable con grid 3x6
- Dialog base: `w-[calc(100%-2rem)]`, `p-4 sm:p-6`, `max-h-[85vh]`, `rounded-lg`
- Grids responsive en 6 páginas (catalog/*, purchase-orders, scan, orders)
- Tablas: columnas secundarias ocultas en mobile (orders, expenses)
- Search inputs: `min-w-0` en 5 páginas
- Layout: `viewportFit: "cover"` para notch iOS
- CSS: utility `.safe-bottom` con `env(safe-area-inset-bottom)`

### Commit 2: `e12e0f4` — Segunda pasada (10 archivos)
- Card: padding responsive `p-4 sm:p-6`
- Table: cell padding responsive `p-2 sm:p-4`
- Notification-bell: dropdown `w-[calc(100vw-2rem)] sm:w-80`, `max-h-[70vh]`
- Slide-canvas, publish-queue, suppliers, returns, editor-home adaptados
- Page-header: quitar `flex-shrink-0` que bloqueaba wrap

### Commit 3: `555fb47` — Fix thumbnails dashboard
- Dashboard usaba `<img>` nativo → imágenes de `www.disfracesmary.com` no cargaban
- Cambiado a `<Image>` de next/image que proxea via `/_next/image`
- Mismo patrón que usa el catálogo (que sí funcionaba)

### Verificación visual en producción (375x812 DevTools)
- Dashboard: ✅ stats 2x2, accesos rápidos, thumbnails con fotos
- Catálogo: ✅ grid 2 cols, filtros wrapping, tarjetas proporcionales
- Pedidos: ✅ tabla adaptada, columnas ocultas en mobile
- Gastos: ✅ filtros con flex-wrap
- Inventario: ✅ stats 2x2
- Reportes: ✅ stats responsive
- Nav inferior: ✅ 5 items claros + menú "Más" funcional
- Overflow horizontal: ✅ 0px en todas las páginas verificadas

### Páginas verificadas sin cambios necesarios
generator, groups, customers, promotions, qr, campaigns, reports, ml-labels, login, tienda, quick-actions, display/*, admin/mobile, sync, assistant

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

- Verificar responsive en dispositivos reales (iPhone, Android físicos)
- Pruebas Playwright responsive (opcional)
- Imágenes de 4 productos apuntan a `www.disfracesmary.com/uploads/` (no existen en disco — next/image las proxea correctamente, pero los archivos originales están perdidos)

## Para retomar

```bash
cd marketplace-manager/apps/web
git status
pnpm test                           # 1058+ tests
npx tsc --noEmit --pretty false     # 0 errores
```
