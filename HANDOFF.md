# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.

## Estado general

- **Fecha:** 2026-12-27
- **Branch:** `main`
- **Último commit:** `940187a` (feat: agente local Windows)
- **Tests:** 1058 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Producción:** `manager.disfracesmary.com` operativo

## Módulo ML Labels — Estado por fase

| Fase | Estado | Commit |
|------|--------|--------|
| F0 — Auditoría e investigación | ✅ | `71f17b4` |
| F1 — Modelos Prisma + crypto + API client | ✅ | `e5a30c1` |
| F2 — OAuth multicuenta | ✅ | `d830dc3` |
| F3 — Worker de consulta de ventas | ✅ | `791ea1a` |
| F4 — Descarga de etiquetas | ✅ | `791ea1a` |
| F5 — Procesamiento PDF (estructura) | ✅ | `791ea1a` |
| F6 — Agente local Windows | ✅ | `940187a` |
| F7 — Cola de impresión | ✅ | `791ea1a` |
| F8 — UI completa | ✅ | `791ea1a` |
| F9 — Pruebas reales | Pendiente — requiere app ML en DevCenter + cuenta real |
| F10 — Deploy y documentación | Pendiente — requiere F9 + Docker |

## Archivos creados (ML Labels)

### Documentación (docs/)
mercado-libre-labels.md, mercado-libre-oauth.md, label-print-agent.md, label-pdf-processing.md, label-data-model.md, label-implementation-plan.md

### Schema Prisma (10 modelos nuevos)
MercadoLibreAccount, MlOrder, MlLabel, MlPrintJob, MlPrintEvent, MlPrintAgent, MlPrinterConfig, MlSyncRun, MlOAuthState
Migración: `20261227085402_add_ml_labels_module`

### API Routes (15)
auth/[slot], callback, accounts, accounts/[slot]/disconnect, accounts/[slot]/reconnect, orders, labels, labels/[id], print-jobs (CRUD), print-jobs/pending, print-jobs/[id]/document, print-jobs/[id]/reprint, agents, agents/heartbeat, stats

### Lib (4 módulos)
lib/ml-labels/crypto.ts, ml-api-client.ts, token-manager.ts, sync-worker.ts

### Páginas (6)
/ml-labels (dashboard), accounts, orders, labels, print, settings

### Tests (3 archivos, 36 tests)
ml-labels-crypto.test.ts (9), ml-labels-api-client.test.ts (13), ml-labels-oauth.test.ts (14)

### Agente Windows
ml-labels-agent/ — Node.js, TypeScript, SumatraPDF, polling, heartbeat

## Para F9 (pruebas reales)

1. ~~Crear app en https://developers.mercadolibre.com.mx/~~ ✅ Creada (En Revisión)
   - **Client ID:** `6268394731838752`
   - **Redirect URI:** `https://manager.disfracesmary.com/api/ml-labels/callback`
   - **Permisos:** Venta y envíos (Lectura y escritura), Refresh Token
2. Esperar aprobación de ML → obtener Client Secret
3. Configurar variables: ML_APP_ID, ML_APP_SECRET, ML_REDIRECT_URI, ML_TOKEN_ENCRYPTION_KEY
4. Conectar primera cuenta de prueba
5. Verificar flujo completo: OAuth → consulta → descarga → impresión
6. Ajustar perfil de impresión Brother según resultado físico

## Para F10 (deploy)

1. Build Docker + SCP + PM2
2. Aplicar migración `add_ml_labels_module` en producción
3. Configurar variables de entorno en producción
4. Instalar agente Windows en la computadora con la Brother
