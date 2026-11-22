# Pre-deploy Checklist — Publicador de Ventas
## Requisitos antes de autorizar la instalación en el Droplet

**Fecha de última actualización: 2026-11-22**

---

## Plan de despliegue por etapas

| Etapa | Acción | Autorización |
|-------|--------|-------------|
| A | Inspección de solo lectura del Droplet | ✅ Autorizada |
| B | Verificación de respaldos | ✅ Autorizada |
| C | Instalación de Publicador (BD + app + storage) | Requiere confirmación post-A |
| D | Nginx + Cloudflare Access + cron | Requiere confirmación post-C |
| E | Prueba real de extensión Chrome y alta de producto | Requiere confirmación post-D |
| F | Validación de memoria, logs y rollback | Requiere confirmación post-E |
| G | Uso cotidiano (go-live) | Requiere confirmación post-F |

**Inventario compartido DM ↔ Publicador: desactivado hasta nueva autorización.**

---

## Estado de los bloqueadores

| BLQ | Descripción | Estado código | Verificación pendiente (en Droplet) |
|-----|-------------|---------------|-------------------------------------|
| BLQ-1 | Extensión Chrome con CF Access + NextAuth | ✅ Fix aplicado | Login real en Chrome — Etapa E |
| BLQ-2 | Worker autónomo sin cookies | ✅ Verificado localmente | Ejecución desde release instalado — Etapa D |
| BLQ-3 | Imágenes públicas aisladas | ✅ Nginx configurado | Bypass CF Access efectivo — Etapa D |
| Integración | 11 tests en BD aislada | ✅ 11/11 en `publicador_test` | Migración producción — Etapa C |

---

## PASO 1 — Inspección del Droplet (solo lectura)

Ejecutar desde la máquina local:
```bash
ssh root@<DROPLET_IP> 'bash -s' < deploy/inspect-droplet.sh > informe-droplet-$(date +%Y%m%d).txt
```

| Check | Estado |
|---|---|
| [ ] OS Ubuntu 24.04 confirmado | |
| [ ] Node.js v22.x disponible | |
| [ ] OpenSSL 3.x (`libssl3`) presente | |
| [ ] Nginx activo y sirviendo `disfracesmary.com` | |
| [ ] `nginx -t` sin errores | |
| [ ] PM2 instalado (v5.x mínimo) | |
| [ ] PostgreSQL activo | |
| [ ] Puerto 3001 libre | |
| [ ] Memoria libre ≥ 200 MB | |
| [ ] Disco raíz < 80% usado | |
| [ ] Disfraces Mary responde durante la inspección | |
| [ ] Snapshot de DigitalOcean disponible o backup PostgreSQL reciente | |

---

## PASO 2 — Tests de integración (BD aislada)

**Resultado confirmado el 2026-11-22:**
```
Database: postgresql://localhost:5432/publicador_test (aislada, no publicador_dev)
Tests: 11/11 passed
Duration: 179ms
```

Para re-ejecutar antes del deploy:
```bash
cd marketplace-manager/apps/web

# Aplicar schema a la BD de prueba (si no existe o cambió)
DATABASE_URL="postgresql://mary:mary123@localhost:5432/publicador_test" \
  pnpm exec prisma db push

# Ejecutar los 11 tests
DATABASE_URL="postgresql://mary:mary123@localhost:5432/publicador_test" \
  RUN_INTEGRATION_TESTS=1 \
  pnpm test --run __tests__/integration/images-real.test.ts
```

| Check | Estado |
|---|---|
| [x] 11/11 tests pasan contra `publicador_test` | ✅ 2026-11-22 |
| [x] Los tests usan `publicador_test`, no `publicador_dev` ni producción | ✅ 2026-11-22 |
| [ ] Re-ejecutar si se modificó `storage-cleanup.ts` o `local-driver.ts` antes del deploy | |

---

## PASO 3 — BLQ-2: Worker de limpieza (cron del sistema)

### Qué hay implementado y verificado

| Archivo | Descripción | Estado |
|---|---|---|
| `scripts/cleanup-worker.mjs` | Worker **auto-contenido** — sin imports de `lib/` | ✅ Probado localmente |
| `scripts/run-cleanup.sh` | Wrapper con `flock` — evita ejecuciones simultáneas | ✅ CI aplica `chmod +x` |
| `deploy/cron.d/publicador-cleanup` | Drop-in de `/etc/cron.d/` — usuario `publicador`, cada hora | Instalar en Etapa D |

**Por qué `cleanup-worker.mjs` es auto-contenido:**
Next.js standalone compila `lib/*.ts` dentro del bundle de `server.js`. No existe `lib/storage-cleanup.js` como archivo separado en el standalone. El worker reimplementa directamente la lógica de cleanup usando solo `@prisma/client` (ya incluido en el standalone), `@aws-sdk/client-s3` (en `serverExternalPackages`) y módulos built-in de Node.js.

**Verificación local ejecutada:**
```
DATABASE_URL=postgresql://localhost/publicador_test CLEANUP_DRY_RUN=1 node scripts/cleanup-worker.mjs
→ Conectado a PostgreSQL. Ciclo completado. processed=0 resolved=0 failed=0 skippedConcurrent=0
```

### Pasos de activación en el Droplet (después de autorización)

```bash
# 1. Crear usuario de servicio (sin shell, sin sudo)
adduser --system --no-create-home --group --shell /usr/sbin/nologin publicador

# 2. Dar acceso al directorio de la app y logs
chown -R publicador:publicador /var/www/publicador/
mkdir -p /var/log/publicador
chown publicador:publicador /var/log/publicador

# 3. Dar permiso de ejecución al wrapper (incluido en el artefacto)
chmod +x /var/www/publicador/current/scripts/run-cleanup.sh

# 4. Instalar cron drop-in
cp deploy/cron.d/publicador-cleanup /etc/cron.d/publicador-cleanup
chmod 644 /etc/cron.d/publicador-cleanup

# 5. Verificar que funciona manualmente
sudo -u publicador /var/www/publicador/current/scripts/run-cleanup.sh
cat /var/log/publicador/cleanup.log

# 6. Verificar que cron lo levanta
crontab -l -u publicador
```

| Check | Estado |
|---|---|
| [ ] Usuario `publicador` creado en Droplet | |
| [ ] `run-cleanup.sh` ejecutable y con permisos correctos | |
| [ ] Cron drop-in instalado en `/etc/cron.d/` | |
| [ ] Primera ejecución manual exitosa con `sudo -u publicador` | |
| [ ] Logs en `/var/log/publicador/cleanup.log` correctos | |
| [ ] Solo un método activo (cron del sistema O PM2, no ambos) | |

---

## PASO 4 — BLQ-3: Imágenes públicas del catálogo

### Separación de acceso

| URL | Acceso | Mecanismo |
|---|---|---|
| `manager.disfracesmary.com/*` | **Privado** | Cloudflare Access + NextAuth v5 |
| `manager.disfracesmary.com/uploads/*` | **Público** | Bypass de Cloudflare Access |

### ¿Qué archivos hay en `/uploads/`?

Todos los archivos en `UPLOAD_DIR` son imágenes de productos del catálogo. No hay archivos privados, temporales ni documentos internos en esa ruta. El path es:
```
/uploads/{productId}/{timestamp}-{order}-{filename.ext}
```

La URL no es enumerable sin conocer los IDs de producto (que son CUIDs). `autoindex off` previene el listado de directorios.

**Ventana de riesgo mínima**: si un upload llega al filesystem pero falla la transacción de BD, el archivo existe brevemente como "huérfano" antes de que el worker lo elimine. Es una imagen de producto no registrada — no hay información sensible.

### Whitelist Nginx (ya configurada en `nginx-manager.conf`)

```nginx
location /uploads/ {
    alias /var/www/publicador/shared/uploads/;
    location ~* \.(php|sh|pl|py|rb|exe|cgi|phtml|php3|php4|php5|php7)$ { return 403; }
    location ~* \.(jpg|jpeg|png|webp|gif)$ {
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header X-Content-Type-Options "nosniff" always;
        try_files $uri =404;
    }
    location / { return 403; }   # cualquier otro tipo → 403
    autoindex off;
}
```

### Configuración Cloudflare Access

En **Cloudflare Zero Trust → Access → Applications → manager.disfracesmary.com**:

1. Ir a la aplicación existente → **Policies** → **Add a policy**
2. Configurar:
   ```
   Policy name:  Public Uploads Bypass
   Action:       Bypass
   Rules:
     Include → Selector: "Path" → Value: /uploads/*
   ```
3. Mover esta política **por encima** de la política principal de autenticación
4. Guardar

> **"Bypass"** (no "Allow") es la acción correcta. Con Bypass, CF Access no valida
> ningún JWT ni cookie — las imágenes se sirven directamente desde Nginx sin
> ningún challenge de autenticación. Esto es lo que necesita `disfracesmary.com`
> para cargar imágenes del catálogo sin que el browser del cliente final tenga
> que autenticarse contra CF Access.

### Uso desde disfracesmary.com

Las imágenes del catálogo se referenciarán como:
```html
<img src="https://manager.disfracesmary.com/uploads/{productId}/{filename}.jpg" />
```

No se requiere CORS especial — las etiquetas `<img>` hacen peticiones sin credenciales y no están sujetas a CORS. El bypass de CF Access garantiza que esas peticiones no reciban un redirect de autenticación.

| Check | Estado |
|---|---|
| [ ] Política "Public Uploads Bypass" creada en CF Zero Trust | |
| [ ] Verificar: `curl -I https://manager.disfracesmary.com/uploads/test.jpg` responde sin redirect a CF Access | |
| [ ] Verificar: `.php` → 403, `.sh` → 403, `.exe` → 403 | |
| [ ] Verificar: `manager.disfracesmary.com/admin` sigue requiriendo login de CF Access | |
| [ ] Verificar: las imágenes cargan correctamente desde `disfracesmary.com` | |
| [ ] Solo hay un archivo de configuración Nginx activo: `nginx-manager.conf` | |

---

## PASO 5 — BLQ-1: Extensión Chrome

### Hallazgos del análisis de código

**Seguridad: fix aplicado en esta sesión (2026-11-21)**

`config.ts` tenía un bug: `getApiBase()` leía `chrome.storage.local.apiUrl` y lo usaba sin validar el hostname. Un atacante que pudiera escribir en el storage de la extensión podría redirigir credenciales a un dominio malicioso.

**Fix**: `getApiBase()` ahora llama a `validateApiUrl()` antes de usar el valor almacenado. Si el hostname no está en `ALLOWED_HOSTNAMES`, cae al default seguro (`manager.disfracesmary.com`).

```ts
// ALLOWED_HOSTNAMES en config.ts
const ALLOWED_HOSTNAMES = ["localhost", "127.0.0.1", "manager.disfracesmary.com"];
```

**Flujo de autenticación de la extensión:**

1. `credentials: "include"` en todos los `fetch()` → el browser envía automáticamente:
   - Cookie `CF_Authorization` (sesión de Cloudflare Access)
   - Cookie `next-auth.session-token` (sesión de NextAuth)
2. CF Access valida `CF_Authorization` en su edge → pasa a Next.js si válido
3. NextAuth valida `next-auth.session-token` → protege las rutas de API
4. `checkConnection()` detecta 403 de CF Access o 401 de NextAuth → muestra estado al usuario

**El usuario debe haber iniciado sesión previamente en el browser:**
- Una vez en CF Access (abre `manager.disfracesmary.com` → login con CF)
- Una vez en NextAuth (login con email/password en la app)
- La extensión reutiliza esas sesiones, no almacena tokens propios

### Checklist de prueba en Chrome real

| Check | Estado |
|---|---|
| [ ] Compilar extensión en modo producción: `cd apps/extension && pnpm build` | |
| [ ] Cargar extensión en `chrome://extensions` → modo desarrollador → "Cargar sin empaquetar" | |
| [ ] Navegar a `manager.disfracesmary.com` → CF Access pide autenticación | |
| [ ] Completar CF Access login → pantalla de NextAuth | |
| [ ] Completar NextAuth login → acceder al panel | |
| [ ] Abrir extensión (icono en toolbar) → Side Panel aparece | |
| [ ] `checkConnection()` retorna `authenticated: true` | |
| [ ] Listar productos → `/api/products` responde 200 con datos reales | |
| [ ] Las imágenes de producto cargan desde `/uploads/` | |
| [ ] Navegar a Facebook Marketplace → extension autocompletó campos | |
| [ ] Sesión CF Access expira → extensión muestra estado desconectado (no error silencioso) | |
| [ ] Intentar `chrome.storage.local.set({ apiUrl: "https://evil.com" })` en DevTools → `getApiBase()` devuelve `manager.disfracesmary.com` (no evil.com) | |

### Riesgo de permisos `debugger`

La extensión usa `chrome.debugger` para generar clics `isTrusted: true` en el formulario de Facebook. Chrome muestra un banner amarillo "DevTools is debugging this browser" al adjuntar el debugger. El usuario verá ese banner brevemente durante el autorrelleno. No es un bug — es el comportamiento esperado de Chrome con este permiso. Documentar en la guía de usuario.

---

## Autorización final

Cuando todos los checks anteriores estén marcados:

| Acción | Autorización |
|---|---|
| Crear carpetas, usuario `publicador` y usuario de BD | Requiere confirmación |
| Instalar artefacto y arrancar Publicador (`pm2 start`) | Requiere confirmación |
| Instalar cron drop-in en `/etc/cron.d/` | Requiere confirmación |
| Configurar Nginx con `nginx-manager.conf` | Requiere confirmación |
| Crear bypass en Cloudflare Access para `/uploads/*` | Requiere confirmación |
| Cambiar DNS a Cloudflare | Requiere confirmación |
| Migrar PostgreSQL de producción | Requiere confirmación |
| **Activar inventario compartido DM ↔ Publicador** | **No activar en primer deploy** |

---

## Objetivo del primer deploy privado

Verificar que Guille puede:
1. Acceder a `manager.disfracesmary.com` desde el celular
2. Iniciar sesión (CF Access + NextAuth)
3. Crear un disfraz con título, precio, categoría e imágenes
4. Confirmar que los datos persisten tras cerrar y reabrir el browser
5. Confirmar que las imágenes cargan correctamente

La sincronización de inventario con la tienda queda para activación posterior.
