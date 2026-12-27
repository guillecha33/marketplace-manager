# Deploy y Operaciones

## Infraestructura

- **Servidor:** Droplet DigitalOcean (64.227.16.133), Ubuntu, 1 GB RAM
- **Dominio:** `manager.disfracesmary.com`
- **Proceso:** PM2 (config: `deploy/pm2.config.js`)
- **Reverse proxy:** Nginx (config: `deploy/nginx-manager.conf`)
- **BD:** PostgreSQL 16 local en el Droplet
- **Coexistencia:** WordPress de disfracesmary.com corre en el mismo servidor

## Flujo de deploy

```
1. Local: pnpm build  (o Docker build con deploy/Dockerfile.build)
2. SCP artefacto al Droplet
3. Droplet: extraer
4. Droplet: npx prisma migrate deploy  (si hay migraciones nuevas)
5. Droplet: pm2 restart
6. Verificar: deploy/health-check.sh
```

**IMPORTANTE:** NO compilar Next.js en el Droplet (1 GB RAM, insuficiente).

## Scripts disponibles

| Script | Función |
|--------|---------|
| `deploy/deploy-mobile-api.sh` | Deploy principal automatizado |
| `deploy/Dockerfile.build` | Build en Docker para artefacto Linux |
| `deploy/health-check.sh` | Verificación post-deploy (HTTP 200) |
| `deploy/inspect-droplet.sh` | Diagnóstico del servidor |
| `deploy/PRE-DEPLOY-CHECKLIST.md` | Checklist manual antes de deploy |
| `deploy/DEPLOY.md` | Guía detallada de deploy |

## Pre-deploy checklist

1. `pnpm test` → 975+ tests pasan
2. `npx tsc --noEmit` → 0 errores
3. `pnpm build` → build exitoso
4. `git status` → cambios commiteados
5. Revisar migraciones pendientes
6. Leer `deploy/PRE-DEPLOY-CHECKLIST.md`

## Migraciones en producción

```bash
# En el Droplet, dentro del directorio de la app:
npx prisma migrate deploy
```

- Solo ejecutar DESPUÉS de subir el artefacto nuevo
- Verificar que el schema es compatible con el código desplegado
- Si falla, NO reiniciar PM2 — el código viejo sigue siendo compatible

## Rollback

1. Mantener el artefacto anterior en el Droplet
2. Restaurar archivos del artefacto anterior
3. `pm2 restart`
4. Migraciones NO son reversibles automáticamente — evaluar caso por caso

## Cron jobs

Configuración en `deploy/cron.d/`. Llaman a `POST /api/jobs` con `X-Cron-Key`.

## Monitoreo

- `pm2 status` — Estado del proceso
- `pm2 logs` — Logs en tiempo real
- `deploy/health-check.sh` — HTTP 200 check
- Notificaciones internas del sistema alertan sobre stock bajo, errores sync, etc.

## Variables de entorno requeridas

NO leer ni mostrar los valores. Solo la lista de variables necesarias:
- `DATABASE_URL` — PostgreSQL connection string
- `NEXTAUTH_URL` — URL de producción
- `NEXTAUTH_SECRET` — Secret para NextAuth
- `ANTHROPIC_API_KEY` — API key de Claude (opcional, hay fallback)
- `DISFRACES_MARY_JWT` — JWT para sync con WooCommerce
- `DISFRACES_MARY_SYNC_KEY` — Key para auth de sync
- `STORAGE_DRIVER` — "local" o "spaces"
- `DO_SPACES_*` — Credenciales DigitalOcean Spaces (si STORAGE_DRIVER=spaces)
- `CRON_KEY` — Key para auth de cron jobs
