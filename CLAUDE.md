# Marketplace Manager — Disfraces Mary

Centro de operaciones para la tienda de disfraces Disfraces Mary (México).
Administra catálogo, publicaciones multicanal, inventario, rentabilidad, pedidos, gastos, CRM y más.

- **Producción:** `manager.disfracesmary.com` (Droplet DigitalOcean 64.227.16.133)
- **Tienda:** `disfracesmary.com` (WordPress/WooCommerce, sincronización bidireccional)
- **APK Android:** Repo separado `DM-Floating-Publisher` (Kotlin)

## Modo de trabajo autónomo

Trabaja de forma completamente autónoma. No hagas preguntas al usuario ni esperes confirmación.
Si algo falla, intenta resolverlo antes de reportar. Solo interrumpe ante errores críticos irresolubles.

## Stack técnico

- **Framework:** Next.js 15 (App Router), TypeScript
- **Auth:** NextAuth v5 (bcryptjs solo en Node runtime, NO en middleware Edge)
- **ORM:** Prisma con PostgreSQL 16 — 39 modelos, 29 migraciones
- **UI:** Tailwind CSS, shadcn/ui, Lucide icons, mobile-first
- **IA:** Claude Haiku 4.5 (con fallback local sin API key)
- **Storage:** Local (`/uploads/`) + DigitalOcean Spaces
- **Tests:** Vitest — 975+ tests, 32 skipped (integración)
- **Deploy:** Docker build local → SCP → PM2 en Droplet

## Estructura

```
Publicador-de-ventas/
├── marketplace-manager/apps/web/   ← Código principal
│   ├── app/                        ← 29 páginas + app/api/ (39 dirs)
│   ├── components/                 ← sidebar, mobile-nav, notification-bell, ui/
│   ├── lib/                        ← Lógica de negocio (23 módulos)
│   │   ├── ai/business-tools.ts    ← 11 herramientas del asistente IA
│   │   ├── jobs/                   ← 4 workers (publish-queue, auto-generate, daily-report, sync)
│   │   └── storage/                ← Drivers local + spaces
│   ├── prisma/schema.prisma        ← 39 modelos
│   ├── middleware.ts               ← DENY-BY-DEFAULT (423 líneas)
│   └── __tests__/                  ← 55 archivos de test
├── deploy/                         ← Scripts, Dockerfile, nginx, PM2, health-check
├── docs/                           ← Documentación técnica modular
├── .claude/rules/                  ← Reglas contextuales por módulo
├── HANDOFF.md                      ← Estado actual para continuidad entre sesiones
└── AUTONOMOUS_WORKLOG.md           ← Historial cronológico de iteraciones
```

## Comandos

```bash
cd marketplace-manager/apps/web

# Tests (verificados — funcionan)
pnpm test                                       # = vitest run (suite completa)
npx vitest run __tests__/api-orders.test.ts     # Test específico

# TypeScript
npx tsc --noEmit --pretty false

# Prisma
npx prisma validate --schema=prisma/schema.prisma
npx prisma migrate dev --name nombre_descriptivo  # Solo en desarrollo local

# Dev server
pnpm dev                                        # localhost:3001

# Build producción
pnpm build
```

## Convenciones

- **API routes:** Zod para validación. `requireAuth()` de `lib/api-auth.ts` para auth.
- **Paginación:** Envelope `{ items, total, page, limit }`. Sin limit → array directo (backward compat).
- **Errores:** `NextResponse.json({ error: "mensaje" }, { status: 4xx })`.
- **Auditoría:** `ProductAuditLog` para cambios de precio/stock/delete/restore.
- **Notificaciones:** Fire-and-forget via `lib/notifications.ts`. Nunca bloquear la respuesta.
- **Tests:** Mock pattern con `vi.mock("@/lib/api-auth")` + helpers en `__tests__/helpers/mock-auth.ts`.
- **Middleware:** Toda ruta nueva es ADMIN-only por defecto. Para CATALOG_MANAGER, agregar a `CATALOG_MANAGER_ROUTES`.

## Reglas de seguridad

- NO leer `.env`, `.env.production`, `.env.local`, archivos `.jks`, `.pem`, `.key`
- NO ejecutar migraciones en producción sin autorización explícita
- NO hacer push, deploy ni merge sin autorización
- NO ejecutar `git reset --hard`, `git clean`, ni descartar cambios locales
- NO desactivar tests ni ocultar errores

## Reglas de migraciones

- Crear con `prisma migrate dev --name descriptivo` solo en desarrollo
- Verificar con `prisma validate` antes de crear
- NO aplicar `prisma migrate deploy` en producción sin autorización
- Cada migración debe tener un nombre descriptivo (ej: `add_returns`, `add_notifications`)

## Documentación modular — consultar antes de modificar

| Área | Documento | Cuándo |
|------|-----------|--------|
| Schema/modelos Prisma | `docs/database.md` | Crear/modificar modelos o migraciones |
| Endpoints API | `docs/api.md` | Crear/modificar rutas API |
| Auth y middleware | `docs/authentication.md` | Cambiar permisos, roles, auth |
| Workers y jobs | `docs/workers.md` | Tocar lib/jobs/, cron, automatizaciones |
| Integraciones externas | `docs/integrations.md` | Sync, mobile API, display TV, Chrome ext |
| Deploy y rollback | `docs/deployment.md` | Deployar o resolver incidentes en producción |
| Arquitectura general | `docs/architecture.md` | Decisiones de diseño, visión del sistema |

## Continuidad entre sesiones

- **Al comenzar:** Lee `CLAUDE.md` y `HANDOFF.md`. Verifica `git status`. Consulta docs según la tarea.
- **Al terminar:** Actualiza `HANDOFF.md` y `AUTONOMOUS_WORKLOG.md` con estado real.
- **HANDOFF.md:** Fotografía del estado actual, archivos tocados, siguiente tarea.
- **AUTONOMOUS_WORKLOG.md:** Historial cronológico de iteraciones. No duplicar con HANDOFF.

## Reglas de Git

- NO hacer commit de `.env*`, credenciales ni secretos
- Commits atómicos y descriptivos: `fix(módulo): descripción`, `feat(módulo): descripción`
- NO push sin autorización del usuario
- NO reescribir historial (rebase -i, amend de commits publicados, force push)
