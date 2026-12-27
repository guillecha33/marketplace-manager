# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.
> Verifica `git status` antes de modificar cualquier archivo.
> Consulta docs/ solo para el módulo que vayas a tocar.

## Estado general

- **Fecha:** 2026-12-27
- **Branch:** `main`
- **Último commit:** pendiente (iteración 46 sin commit aún)
- **Tests:** 1022 pasan, 32 skipped (integración), 0 fallos
- **TypeScript:** Limpio (0 errores)
- **Build:** Funcional
- **Producción:** `manager.disfracesmary.com` operativo (PM2 online, HTTP 200)

## Fases completadas

| Fase | Estado |
|------|--------|
| F1 — Estabilidad | 100% |
| F2 — Rentabilidad | 100% |
| F3 — Inventario | 100% |
| F3 — Publisher multicanal | 100% |
| F5 — Automatizaciones | 100% |
| F6 — IA | 100% |
| F7 — Dashboard | 100% |
| F8 — Experiencia Móvil | 100% |
| F9 — Complementarias | 100% |

## Trabajo recién completado (iteración 46)

**Cobertura completa de las últimas 8 rutas API sin tests (+47 tests):**
- `api-sync-operations.test.ts` (16 tests): sync/logs (GET), sync/pull (POST), sync/push (POST)
- `api-entity-products.test.ts` (16 tests): campaigns/[id]/products (POST/DELETE), promotions/[id]/products (POST/DELETE)
- `api-public-routes.test.ts` (15 tests): img proxy (GET), tienda (GET), tienda/[id] (GET)

**Todas las rutas API del proyecto ahora tienen cobertura de tests.**

## Commits pendientes de deploy

| Commit | Contenido |
|--------|-----------|
| `11bac2a` | Documentación modular + CLAUDE.md + HANDOFF.md |
| (pendiente) | Tests de las últimas 8 rutas API (+47 tests, 1022 total) |

Los anteriores (`26e1adf`, `1fb76f5`, `5d579bd`) ya están en origin/main.

## Migraciones pendientes en producción

- `20261226020000_add_presentation_scheduling` — Campos de horario en Presentation

## Cambios locales sin commit

- 3 archivos de test nuevos (api-sync-operations, api-entity-products, api-public-routes)
- `tsconfig.tsbuildinfo` (auto-generado)

## Pendientes prioritarios

1. **Commit + push** de los tests nuevos
2. **Deploy** — Commits pendientes. Requiere Docker Desktop funcionando.
3. **Migración** — `add_presentation_scheduling` pendiente en producción
4. **Mejoras futuras** — Todo F1-F9 está al 100%. Posibles mejoras: PWA offline, push notifications, reportes avanzados

## Bugs conocidos

Ninguno. 1022 tests cubren todos los flujos y todas las rutas API.

## Riesgos y advertencias

- Docker Desktop ha estado inestable — puede bloquear el deploy
- El Droplet tiene solo 1 GB RAM — no compilar Next.js ahí
- La sync con WooCommerce depende del JWT admin que puede expirar

## Para retomar

```bash
cd marketplace-manager/apps/web
git status                          # Verificar estado
pnpm test                           # Confirmar 1022+ tests
npx tsc --noEmit --pretty false     # Confirmar typecheck limpio
```
