# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-28
- **Branch:** `main`
- **Último commit:** `d22c62a` (feat: adaptación responsive mobile-first)
- **Tests:** 1058 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` operativo con ML Labels activo

## Adaptación responsive — COMPLETADA

### Cambios realizados (16 archivos, commit `d22c62a`)

**Infraestructura:**
- `globals.css` — Utility `.safe-bottom` con `env(safe-area-inset-bottom)`
- `layout.tsx` — `viewportFit: "cover"` para soporte de notch iOS
- `ui/dialog.tsx` — Base: `w-[calc(100%-2rem)]`, `p-4 sm:p-6`, `max-h-[85vh]`, `rounded-lg`

**Componentes core:**
- `mobile-nav.tsx` — Rediseño completo: 4 items primarios (Inicio, Catálogo, Pedidos, Inventario) + botón "Más" con menú grid desplegable (antes: 13 items inutilizables en barra inferior)
- `page-header.tsx` — `flex-wrap` para que title + actions se apilen en móvil

**Tablas responsive:**
- `orders/page.tsx` — "Estado pago" oculto en `< sm`
- `expenses/page.tsx` — "Categoría" oculta en `< sm`
- Otras tablas (customers, campaigns, promotions, qr) ya tenían responsive previo

**Grids responsive (6 archivos):**
- `catalog/new`, `catalog/[id]`, `catalog/quick-add` — `grid-cols-2 sm:grid-cols-3/4`
- `purchase-orders` — `grid-cols-2 sm:grid-cols-3 md:grid-cols-6`
- `scan`, `orders` — `grid-cols-2 sm:grid-cols-3`

**Search inputs (5 archivos):**
- `catalog`, `labels`, `expenses`, `inventory`, `orders` — `min-w-[200px]` → `min-w-0`

**Dashboard:**
- Barra de sync: `flex-col sm:flex-row` para apilar en móvil

## Módulo ML Labels — OPERATIVO EN PRODUCCIÓN

### Estado por fase

| Fase | Estado |
|------|--------|
| F0 — Auditoría e investigación | ✅ |
| F1 — Modelos Prisma + crypto + API client | ✅ |
| F2 — OAuth multicuenta | ✅ |
| F3 — Worker de consulta de ventas | ✅ |
| F4 — Descarga de etiquetas | ✅ |
| F5 — Procesamiento PDF (estructura) | ✅ |
| F6 — Agente local Windows | ✅ |
| F7 — Cola de impresión | ✅ |
| F8 — UI completa | ✅ |
| F9 — Pruebas reales con cuentas ML | ✅ |
| F10 — Deploy a producción | ✅ |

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
- Webhooks ML: opcional, puede complementar polling

## Pendientes generales

- Deploy de cambios responsive a producción
- Verificar responsive en dispositivos reales (iPhone, Android)
- Considerar lazy loading de imágenes en catálogo para mobile

## Para retomar

```bash
cd marketplace-manager/apps/web
git status
pnpm test                           # 1058+ tests
npx tsc --noEmit --pretty false     # 0 errores
```
