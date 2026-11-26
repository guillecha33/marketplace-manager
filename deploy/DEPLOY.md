# Despliegue privado — Publicador de Ventas
## manager.disfracesmary.com

**Estado:** preparado para ejecución. No ejecutar cambios en Droplet, DNS ni Cloudflare hasta tener confirmación explícita.

**Restricciones críticas:**
- NO modificar la base de datos de Disfraces Mary.
- NO compilar en producción.
- NO desactivar la tienda durante el despliegue.
- Usar base de datos aislada con credenciales de mínimo privilegio.

---

## Condiciones del Droplet

| Elemento | Valor esperado |
|---|---|
| OS | Ubuntu 24.04 |
| Nginx | Activo, sirviendo `disfracesmary.com` |
| PostgreSQL | Nativo (no Docker) |
| Puerto 3000 | Disfraces Mary Express |
| Puerto 3001 | **Libre** → Next.js Publicador |
| PM2 | Instalado globalmente |
| Node.js | v22.x (NodeSource PPA) |
| Usuario deploy | `deployer` o `www-data` según setup actual |

---

## Etapa 1 — Inspección y respaldos

> **⚠️ REQUIERE AUTORIZACIÓN.** Ejecutar antes de cualquier cambio.

```bash
# 1a. Espacio en disco y memoria
df -h
free -h
# Requisito: ≥ 500 MB libres en disco, ≥ 300 MB RAM disponible

# 1b. Procesos activos
pm2 list
ps aux | grep -E 'node|nginx|postgres' | grep -v grep

# 1c. Puertos en uso
ss -tlnp | grep -E '3000|3001|5432|80|443'
# El puerto 3001 debe estar libre

# 1d. PostgreSQL — bases de datos existentes (NO tocar las de DM)
sudo -u postgres psql -c "\l"

# 1e. Respaldar la base de datos de Disfraces Mary (precaución)
sudo -u postgres pg_dump disfraces_mary_prod \
  > /var/backups/disfraces_mary_$(date +%Y%m%d_%H%M).sql
# Verificar tamaño del backup
ls -lh /var/backups/disfraces_mary_*.sql | tail -1

# 1f. Verificar Nginx activo
nginx -t
systemctl status nginx

# 1g. Versión de Node
node --version
# Debe ser v22.x. Si es menor:
#   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
#   sudo apt-get install -y nodejs
```

---

## Etapa 2 — Preparación de PostgreSQL

> **⚠️ REQUIERE AUTORIZACIÓN.** No tocar bases de datos existentes de DM.

```bash
# 2a. Crear usuario y base de datos para el Publicador
sudo -u postgres psql <<'SQL'
-- Usuario con mínimo privilegio
CREATE USER publicador WITH PASSWORD 'REEMPLAZAR_CON_PASSWORD_SEGURO';

-- Base de datos aislada (NO compartida con Disfraces Mary)
CREATE DATABASE publicador_prod OWNER publicador ENCODING 'UTF8';

-- Privilegios en el schema público
\c publicador_prod
GRANT ALL ON SCHEMA public TO publicador;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO publicador;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO publicador;
SQL

# 2b. Verificar conexión
psql -U publicador -d publicador_prod -h localhost -c "SELECT version();"
# Debe responder sin error

# 2c. Configurar pg_hba.conf si es necesario (acceso local con contraseña)
# grep publicador /etc/postgresql/*/main/pg_hba.conf
# Si no existe regla, añadir:
#   local   publicador_prod   publicador   md5
# y luego: sudo systemctl reload postgresql
```

---

## Etapa 3 — Estructura de directorios

```bash
# 3a. Crear estructura de despliegue
sudo mkdir -p /var/www/publicador/releases
sudo mkdir -p /var/www/publicador/shared/uploads
sudo mkdir -p /var/log/pm2

# 3b. Permisos del directorio de uploads (escritura para el proceso Next.js)
# Ajustar el usuario al que corra el proceso PM2 (ej: ubuntu, deployer, www-data)
DEPLOY_USER=$(whoami)
sudo chown -R $DEPLOY_USER:$DEPLOY_USER /var/www/publicador
sudo chown -R $DEPLOY_USER:$DEPLOY_USER /var/log/pm2
sudo chmod 755 /var/www/publicador/shared/uploads

# 3c. Verificar
ls -la /var/www/publicador/
# Debe mostrar: releases/ shared/
```

---

## Etapa 4 — Descarga y verificación del artefacto

> Los artefactos se generan en GitHub Actions. NO compilar aquí.

```bash
# 4a. Instalar GitHub CLI si no está disponible
# gh --version || (curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg && ...)

# 4b. Descargar el artefacto del último build exitoso
cd /tmp
gh run download \
  --repo Trueno/Publicador-de-ventas \
  --name publicador-standalone \
  --dir /tmp/release-download/
# Ajustar --name según el nombre del artefacto en build-standalone.yml

# Alternativa: descargar manualmente y subir con scp/rsync
# scp publicador-standalone.tar.gz user@droplet:/tmp/

# 4c. Verificar integridad (el SHA256 se publica en la release de GitHub)
sha256sum /tmp/release-download/*.tar.gz

# 4d. Ver contenido del artefacto antes de instalar
tar -tzf /tmp/release-download/*.tar.gz | head -20
# Debe incluir: server.js, .next/, node_modules/, etc.
```

---

## Etapa 5 — Instalación del release

```bash
# 5a. Definir versión del release (usar SHA corto del commit)
RELEASE_ID=$(date +%Y%m%d-%H%M)   # o el SHA del commit, ej: 20261122-abc1234
RELEASE_DIR=/var/www/publicador/releases/$RELEASE_ID

# 5b. Crear directorio del release y extraer artefacto
mkdir -p $RELEASE_DIR
tar -xzf /tmp/release-download/*.tar.gz -C $RELEASE_DIR
# Verificar que server.js existe
ls $RELEASE_DIR/server.js || ls $RELEASE_DIR/apps/web/server.js
# Ajustar el `script` en pm2.config.js según la ubicación encontrada

# 5c. Enlazar el directorio de uploads persistentes
# (evita que las fotos se pierdan en cada deploy)
ln -sfn /var/www/publicador/shared/uploads $RELEASE_DIR/public/uploads

# 5d. Crear .env de producción
cat > /var/www/publicador/shared/.env.production <<'ENV'
DATABASE_URL=postgresql://publicador:PASSWORD@localhost:5432/publicador_prod
AUTH_SECRET=REEMPLAZAR_openssl_rand_base64_32
NEXTAUTH_URL=https://manager.disfracesmary.com
AUTH_TRUST_HOST=true
UPLOAD_DIR=/var/www/publicador/shared/uploads
UPLOAD_BASE_URL=https://manager.disfracesmary.com/uploads
DISFRACES_MARY_SYNC_KEY=REEMPLAZAR_CON_CLAVE_SEGURA
DISFRACES_MARY_API_URL=https://disfracesmary.com/api
ANTHROPIC_API_KEY=
NEXT_TELEMETRY_DISABLED=1
NODE_ENV=production
PORT=3001
HOSTNAME=127.0.0.1
ENV
chmod 600 /var/www/publicador/shared/.env.production

# Generar secretos seguros:
#   AUTH_SECRET:  openssl rand -base64 32
#   SYNC_KEY:     openssl rand -hex 32
#   DB_PASSWORD:  openssl rand -base64 24 | tr -d /=+

# 5e. Enlazar .env al release activo
ln -sf /var/www/publicador/shared/.env.production $RELEASE_DIR/.env.production

# 5f. Copiar pm2.config.js y nginx config al directorio de deploy
mkdir -p $RELEASE_DIR/deploy
cp /var/www/publicador/releases/$RELEASE_ID/../../../deploy/pm2.config.js \
   $RELEASE_DIR/deploy/ 2>/dev/null || true
# (el pm2.config.js ya está en el artefacto bajo deploy/)

# 5g. Activar release (actualizar symlink)
ln -sfn $RELEASE_DIR /var/www/publicador/current
ls -la /var/www/publicador/current
# Debe apuntar a releases/$RELEASE_ID
```

---

## Etapa 6 — Migraciones de base de datos

> Prisma `migrate deploy` aplica todas las migraciones pendientes. Idempotente: seguro de ejecutar más de una vez.

```bash
# 6a. Ejecutar migraciones
cd /var/www/publicador/current
DATABASE_URL="postgresql://publicador:PASSWORD@localhost:5432/publicador_prod" \
  node_modules/.bin/prisma migrate deploy
# Respuesta esperada:
#   All migrations have been successfully applied.

# 6b. Verificar tablas creadas
psql -U publicador -d publicador_prod -h localhost \
  -c "\dt" 2>/dev/null | grep -E "products|users|pending_storage"

# 6c. Crear el primer usuario administrador
cd /var/www/publicador/current
DATABASE_URL="postgresql://publicador:PASSWORD@localhost:5432/publicador_prod" \
ADMIN_EMAIL="admin@disfracesmary.com" \
ADMIN_PASSWORD="CONTRASEÑA_SEGURA_MIN_12" \
ADMIN_NAME="Guille" \
  node --loader ts-node/esm prisma/seed-admin.ts
# Si ts-node no está disponible en standalone, compilar seed-admin localmente
# y subir el .js, o usar el REPL de Node con bcryptjs

# Alternativa directa con bcrypt (si ts-node no está en el standalone):
# node -e "
# const { hash } = require('bcryptjs');
# const { PrismaClient } = require('@prisma/client');
# const db = new PrismaClient();
# hash('CONTRASEÑA_SEGURA', 12).then(h =>
#   db.user.create({ data: { email: 'admin@disfracesmary.com', name: 'Guille',
#                            passwordHash: h, role: 'ADMIN' } })
# ).then(u => { console.log('OK', u.id); db.\$disconnect(); });
# "
```

---

## Etapa 7 — Configuración PM2

```bash
# 7a. Verificar que pm2.config.js tiene la ruta correcta de server.js
#     (ajustar `script` si server.js está en un subdirectorio)
cat /var/www/publicador/current/deploy/pm2.config.js | grep -E "script|cwd"

# 7b. Iniciar la aplicación
cd /var/www/publicador/current
pm2 start deploy/pm2.config.js

# 7c. Verificar que arrancó correctamente
pm2 list
pm2 logs publicador-web --lines 20
# Esperado: "Ready on http://127.0.0.1:3001"

# 7d. Probar que responde localmente
curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/api/auth/session
# Esperado: 200 (devuelve JSON con session=null)

# 7e. Guardar configuración PM2 para reinicio automático
pm2 save
pm2 startup  # genera el comando para systemd; ejecutarlo como root si lo pide
```

---

## Etapa 8 — Configuración Nginx

> **⚠️ RIESGO DE INTERRUPCIÓN:** `nginx reload` puede causar ~1s de downtime si la config es inválida. Siempre validar con `nginx -t` primero.

```bash
# 8a. Instalar configuración (como archivo incluido, NO modificar el default de DM)
sudo cp /var/www/publicador/current/deploy/nginx-manager.conf \
        /etc/nginx/sites-available/manager.disfracesmary.com

sudo ln -sf /etc/nginx/sites-available/manager.disfracesmary.com \
            /etc/nginx/sites-enabled/

# 8b. Crear directorio para los certificados de Cloudflare Origin
sudo mkdir -p /etc/ssl/cloudflare

# 8c. Instalar certificados (descargar desde Cloudflare Dashboard → SSL/TLS → Origin Server)
# Cloudflare Origin Certificate (válido 15 años):
#   sudo nano /etc/ssl/cloudflare/manager.disfracesmary.com.pem
#   sudo nano /etc/ssl/cloudflare/manager.disfracesmary.com.key
# Cloudflare Origin Pull CA:
#   curl -fsSL https://developers.cloudflare.com/ssl/static/authenticated_origin_pull_ca.pem \
#     | sudo tee /etc/ssl/cloudflare/authenticated_origin_pull_ca.pem
sudo chmod 600 /etc/ssl/cloudflare/*.key

# 8d. Validar configuración antes de recargar
sudo nginx -t
# Esperado: "configuration file test is successful"

# 8e. Recargar Nginx (sin downtime si la config es válida)
# ⚠️ Verificar que disfracesmary.com sigue respondiendo después
sudo nginx -s reload

# 8f. Verificar acceso local
curl -sk https://manager.disfracesmary.com/api/auth/session
```

---

## Etapa 9 — Protección Cloudflare Access

> Configurar desde el dashboard de Cloudflare. No requiere cambios en el servidor.

```
1. Cloudflare Dashboard → Zero Trust → Access → Applications
2. Buscar o crear la aplicación "manager.disfracesmary.com"
   - Type: Self-Hosted
   - Domain: manager.disfracesmary.com

3. Política de acceso principal (protege el panel):
   - Action: Allow
   - Rule: Emails → [emails autorizados]

4. Política de bypass para imágenes públicas del catálogo:
   - Action: Bypass
   - Rule: "everyone"
   - Path: /uploads/*

   ⚠️ VERIFICAR que el bypass es solo para /uploads/ y no para /*

5. Verificar que las imágenes se sirven sin autenticación:
   curl -s -o /dev/null -w "%{http_code}" \
     https://manager.disfracesmary.com/uploads/cualquier-imagen.jpg
   # Esperado: 200 (o 404 si no existe, pero NO 401 ni 302 a CF Access)
```

---

## Etapa 10 — Pruebas privadas

```bash
# 10a. Health check del servidor
curl -s https://manager.disfracesmary.com/api/auth/session
# Esperado: {"user":null,"expires":...}

# 10b. Login con el usuario admin
# (desde el navegador con Cloudflare Access activo)
# Abrir: https://manager.disfracesmary.com
# 1. CF Access solicita autenticación de email
# 2. Después: pantalla de login de NextAuth
# 3. Iniciar sesión con admin@disfracesmary.com

# 10c. Upload de imagen de prueba
# (desde la UI del Publicador)

# 10d. Verificar que la imagen es accesible sin autenticación
curl -s -o /dev/null -w "%{http_code}" \
  "https://manager.disfracesmary.com/uploads/[ruta-de-imagen-subida]"
# Esperado: 200

# 10e. Worker de limpieza (prueba manual)
# Desde el navegador autenticado:
curl -s -X POST \
  -H "Cookie: [copiar cookie de sesión desde DevTools]" \
  https://manager.disfracesmary.com/api/admin/storage-cleanup
# Esperado: {"processed":0,"resolved":0,"failed":0,"skippedConcurrent":0}

# 10f. Logs en tiempo real
pm2 logs publicador-web --lines 50
```

---

## Rollback

```bash
# Listar releases disponibles
ls -lt /var/www/publicador/releases/

# Volver al release anterior
PREV_RELEASE=/var/www/publicador/releases/[RELEASE_ANTERIOR]
ln -sfn $PREV_RELEASE /var/www/publicador/current
pm2 restart publicador-web

# Verificar que el rollback funcionó
pm2 logs publicador-web --lines 10
curl -s http://127.0.0.1:3001/api/auth/session
```

---

## Checklist final antes de ejecutar

### Bloqueadores funcionales
- [ ] Puerto 3001 libre en el Droplet
- [ ] Node.js v22.x instalado
- [ ] PM2 instalado globalmente
- [ ] GitHub CLI disponible (o artefacto descargado manualmente)
- [ ] Cloudflare Origin Certificate disponible para instalar

### Bloqueadores de seguridad
- [ ] `AUTH_SECRET` generado con `openssl rand -base64 32` (no reutilizar de desarrollo)
- [ ] Password de PostgreSQL generado con `openssl rand -base64 24` (no hardcodeada)
- [ ] `DISFRACES_MARY_SYNC_KEY` generado con `openssl rand -hex 32`
- [ ] `.env.production` con permisos `chmod 600`
- [ ] Cloudflare Access: bypass SOLO para `/uploads/*`, no para `/*`
- [ ] `ssl_verify_client on` habilitado en Nginx (mTLS con Cloudflare)

### Verificaciones post-deploy
- [ ] `disfracesmary.com` sigue respondiendo (tienda no afectada)
- [ ] `manager.disfracesmary.com` solicita CF Access login
- [ ] Login de NextAuth funciona con credenciales de admin
- [ ] Upload de imagen de prueba funciona
- [ ] Imagen subida accesible sin autenticación desde URL pública
- [ ] `pm2 list` muestra `publicador-web` en estado `online`
- [ ] PostgreSQL `publicador_prod` aislada de las tablas de DM

### Pendientes post-despliegue (no bloquean el lanzamiento)
- [ ] Validación de la extensión Chrome con CF Access + NextAuth en browser real
- [ ] Configuración de DigitalOcean Spaces (reconciliación cloud queda para después)
- [ ] Inventario compartido DM ↔ Publicador (pruebas de ventas concurrentes pendientes)
- [ ] Cron para el worker de limpieza (`POST /api/admin/storage-cleanup`)
  - Sugerencia: `0 3 * * * curl -X POST http://127.0.0.1:3001/api/admin/storage-cleanup -H "X-Internal: 1"` (requiere endpoint sin auth para uso interno o clave dedicada)

---

## Resumen de riesgos

| Riesgo | Probabilidad | Mitigación |
|---|---|---|
| Nginx reload interrumpe tienda | Baja | `nginx -t` antes de recargar |
| Migración Prisma falla | Muy baja | `migrate deploy` es idempotente, rollback disponible |
| Puerto 3001 ocupado | Media | Verificar en etapa 1 |
| Certificado CF inválido | Media | Obtener del dashboard antes de empezar |
| Espacio en disco insuficiente | Baja | Verificar en etapa 1 (≥500 MB) |
| Pérdida de uploads | Nula | Directorio `shared/` fuera de releases, symlink |
