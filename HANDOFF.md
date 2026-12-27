# HANDOFF.md — Estado actual para continuidad

> **Instrucciones:** Al iniciar una nueva sesión, lee este archivo y `CLAUDE.md`.
> Verifica `git status` antes de modificar cualquier archivo.
> Consulta docs/ solo para el módulo que vayas a tocar.

## Estado general

- **Fecha:** 2026-12-27
- **Branch:** `main`
- **Último commit:** `5d579bd` (docs: worklog iteraciones 44-45)
- **Tests:** 975 pasan, 32 skipped (integración), 0 fallos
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

## Trabajo en curso

Ninguno. La última iteración (45) está commiteada y pusheada.

## Commits pendientes de deploy

| Commit | Contenido |
|--------|-----------|
| `26e1adf` | Tests masivos: 140 tests cubriendo 27 rutas API |
| `1fb76f5` | externalUrl/platform en PUT listings + paginación cola + botón Publicar |
| `5d579bd` | Docs: worklog iteraciones 44-45 |

Los commits anteriores (`a702578`..`2394c61`) ya fueron pusheados a origin/main.

## Migraciones pendientes en producción

- `20261226020000_add_presentation_scheduling` — Campos de horario en Presentation

## Cambios locales sin commit

- Solo `tsconfig.tsbuildinfo` (auto-generado, no relevante)

## Pendientes prioritarios

1. **Deploy** — 3 commits con tests y fixes pendientes. Requiere Docker Desktop funcionando.
2. **Tests faltantes** (bajo impacto) — 8 rutas API sin tests:
   - `sync/logs`, `sync/pull`, `sync/push` — requieren mocks complejos de WooCommerce
   - `tienda/[id]` — proxy a WooCommerce
   - `campaigns/[id]/products`, `promotions/[id]/products` — gestión de productos asociados
   - `img` — proxy de imágenes
3. **Migración pendiente** — `add_presentation_scheduling` necesita aplicarse en producción

## Bugs conocidos

Ninguno reportado. La suite de 975 tests cubre los flujos principales.

## Riesgos y advertencias

- Docker Desktop ha estado inestable — puede bloquear el deploy
- El Droplet tiene solo 1 GB RAM — no compilar Next.js ahí
- La sync con WooCommerce depende del JWT admin que puede expirar

## Siguiente tarea recomendada

1. Si Docker funciona → **deployar los 3 commits pendientes** + aplicar migración
2. Si no → **cubrir las 8 rutas API faltantes** con tests
3. O continuar con mejoras de P4+ según el roadmap en AUTONOMOUS_WORKLOG.md

## Para retomar

```bash
cd marketplace-manager/apps/web
git status                          # Verificar estado limpio
pnpm test                           # Confirmar 975+ tests
npx tsc --noEmit --pretty false     # Confirmar typecheck limpio
# Luego consultar AUTONOMOUS_WORKLOG.md para historial
```
