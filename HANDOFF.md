# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.
> Verifica `git status` antes de modificar cualquier archivo.
> Consulta docs/ solo para el módulo que vayas a tocar.

## Estado general

- **Fecha:** 2026-12-27
- **Branch:** `main`
- **Último commit:** `9f7e3b4` (test: cobertura completa de todas las rutas API)
- **Tests:** 1022 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Build:** Funcional
- **Producción:** `manager.disfracesmary.com` operativo (PM2 online, HTTP 200)

## Fases completadas (Manager base)

| Fase | Estado |
|------|--------|
| F1-F9 (Estabilidad → Complementarias) | 100% |
| Cobertura tests: todas las rutas API | 100% |

## Nuevo módulo: ML Labels

### Estado actual: F0 completada (Auditoría e investigación)

**Documentación creada:**
- `docs/mercado-libre-labels.md` — Visión general, arquitectura, flujos
- `docs/mercado-libre-oauth.md` — OAuth 2.0 multicuenta, seguridad de tokens
- `docs/label-print-agent.md` — Agente local Windows, protocolo, instalación
- `docs/label-pdf-processing.md` — Procesamiento PDF, layout 2-up, escala
- `docs/label-data-model.md` — 10 modelos Prisma detallados
- `docs/label-implementation-plan.md` — Plan por fases F0-F10

### Siguiente fase: F1 (Diseño de arquitectura y Prisma)
1. Agregar 10 modelos al `schema.prisma`
2. Crear utilidad de cifrado AES-256-GCM
3. Crear cliente HTTP para ML API
4. Crear migración `add_ml_labels_module`
5. Tests de cifrado y cliente API

### Fases ML Labels restantes
F2: OAuth multicuenta → F3: Consulta ventas → F4: Descarga etiquetas → F5: PDF → F6: Agente Windows → F7: Cola impresión → F8: UI → F9: Pruebas reales → F10: Deploy

## Commits pendientes de deploy

| Commit | Contenido |
|--------|-----------|
| `9f7e3b4` | Tests: cobertura completa de todas las rutas API (+47 tests) |
| `11bac2a` | Documentación modular + CLAUDE.md + HANDOFF.md |
| (sin commit) | Documentación ML Labels (6 archivos en docs/) |

## Migraciones pendientes en producción

- `20261226020000_add_presentation_scheduling` — Campos de horario en Presentation

## Variables de entorno nuevas requeridas (ML Labels)

| Variable | Descripción | Necesaria en |
|----------|-------------|-------------|
| `ML_APP_ID` | Client ID app ML | F2 (OAuth) |
| `ML_APP_SECRET` | Client Secret | F2 |
| `ML_REDIRECT_URI` | Callback URL | F2 |
| `ML_TOKEN_ENCRYPTION_KEY` | AES-256 key (64 hex) | F2 |

## Riesgos y advertencias

- Docker Desktop inestable — puede bloquear deploy
- Droplet 1 GB RAM — no compilar Next.js ahí
- App de ML necesita crearse en DevCenter (https://developers.mercadolibre.com.mx/)
- Refresh token de ML rota en cada renovación — implementar lock atómico

## Para retomar

```bash
cd marketplace-manager/apps/web
git status                          # Verificar estado
pnpm test                           # Confirmar 1022+ tests
npx tsc --noEmit --pretty false     # Confirmar typecheck limpio
# Leer docs/label-implementation-plan.md para próxima fase
```
