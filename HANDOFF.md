# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-28
- **Branch:** `main`
- **Último commit:** `a8e8162` (fix: response_type=pdf para etiquetas ML)
- **Tests:** 1058 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` operativo con ML Labels activo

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

### Resultados del primer sync real
- 7 ventas detectadas en las 4 cuentas
- 5 etiquetas PDF descargadas exitosamente (~50 KB cada una)
- 1 etiqueta no disponible (envío ya despachado → NOT_PRINTABLE_STATUS)
- 1 venta con envío pendiente (sin etiqueta disponible aún)

### Bug corregido en producción
- `response_type=pdf2` → ML retornaba 400 "Invalid response type"
- Corregido a `response_type=pdf` — confirmado con prueba directa en API de ML

### App ML DevCenter
- **Client ID:** `6268394731838752`
- **Estado:** Producción (aprobada)
- **Variables configuradas** en Droplet: ML_APP_ID, ML_APP_SECRET, ML_REDIRECT_URI, ML_TOKEN_ENCRYPTION_KEY

### Mejoras implementadas post-launch
- Botón "Conectar" visible (azul, antes invisible por bg-dm-accent)
- Acceso CATALOG_MANAGER a todo el módulo ML Labels
- Edición de nombre de cuentas (PUT /api/ml-labels/accounts/[slot])
- Tabla de ventas sortable por columna con indicador visual
- Redirect callback usa NEXTAUTH_URL (antes usaba 0.0.0.0)

### Pendientes ML Labels
- Agente local Windows: pendiente instalación en PC con Brother DCP-T730DW
- Procesamiento PDF 2-up: pendiente implementar layout para impresión
- Cron automático: pendiente configurar sync cada 10 min
- Webhooks ML: opcional, puede complementar polling

## Siguiente tarea: Adaptación responsive completa

Tarea pendiente de ejecutar: auditoría y adaptación responsive de toda la aplicación para móviles, tablets y escritorio.

## Para retomar

```bash
cd marketplace-manager/apps/web
git status
pnpm test                           # 1058+ tests
npx tsc --noEmit --pretty false     # 0 errores
```
