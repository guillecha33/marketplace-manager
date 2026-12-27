# Autenticación y Permisos

## Mecanismos de auth (4 independientes)

| Mecanismo | Verificación | Archivo | Usado por |
|-----------|-------------|---------|-----------|
| NextAuth v5 session | Cookie de sesión | `lib/auth.ts`, `lib/api-auth.ts` | Web (páginas y API) |
| Bearer token (mobile) | SHA-256 hash en `MobileDevice.tokenHash` | `lib/mobile-api-auth.ts` | APK Android |
| Device token (display) | SHA-256 hash en `DisplayDevice.tokenHash` | `lib/display-auth.ts` | TV Showcase |
| X-Sync-Key header | Comparación con env var | `lib/sync-key.ts` | Sync DM ↔ Manager |
| X-Cron-Key header | Comparación con env var | `app/api/jobs/route.ts` | Cron jobs |

## Middleware — DENY BY DEFAULT

Archivo: `middleware.ts` (423 líneas).

```
Request
  → ¿Ruta pública? (/api/auth/*, assets, /login) → PASS
  → ¿isDisplayRoute()? → PASS (handler verifica device token)
  → ¿isMobileRoute()? → PASS (handler verifica Bearer token)
  → ¿Sync route? → PASS (handler verifica X-Sync-Key)
  → ¿/r/[slug]? → PASS (enlace corto público)
  → ¿Sin sesión? → 401 (API) o redirect /login (páginas)
  → ¿ADMIN? → PASS (acceso total)
  → ¿CATALOG_MANAGER? → verificar CATALOG_MANAGER_ROUTES
       → Ruta + método en lista → PASS
       → No está → 403
  → Otro → 403
```

## Roles

| Rol | Acceso |
|-----|--------|
| `ADMIN` | Todo. Únicamente ADMIN puede: orders, expenses, reports, promotions, campaigns, suppliers, purchase-orders, jobs, channel-commissions (PUT), admin/* |
| `CATALOG_MANAGER` | Catálogo (CRUD), inventario, publicaciones, generador, templates, drafts, grupos, showcase (excepto devices), links, search, notifications, chat, quick-actions, scanner, labels, returns |

## CATALOG_MANAGER_ROUTES

Definido en `middleware.ts` ~línea 163. Array de `{ pattern: RegExp, methods: string[] }`.
- `methods: []` → permite todos los métodos (usado para páginas).
- `methods: ["GET", "POST"]` → solo esos métodos.

**Para dar acceso CM a una ruta nueva:**
```typescript
// En middleware.ts, dentro del array CATALOG_MANAGER_ROUTES:
{ pattern: /^\/api\/nueva-ruta$/, methods: ["GET", "POST"] },
// Para página:
{ pattern: /^\/nueva-pagina$/, methods: [] },
```

## Edge Runtime

El middleware corre en Edge Runtime. `bcryptjs` NO se puede importar ahí.
- `lib/auth.config.ts` → Config sin bcrypt, usada por middleware.
- `lib/auth.ts` → Config completa con bcrypt, usada por route handlers (Node runtime).

## Cuentas conocidas en producción

- `admin@disfracesmary.com` — ADMIN (principal)
- `carlitos@disfracesmary.com` — CATALOG_MANAGER
- `lili@disfracesmary.com` — CATALOG_MANAGER
- `patricio@disfracesmary.com` — CATALOG_MANAGER
