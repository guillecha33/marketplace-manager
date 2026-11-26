# Despliegue en producción — Publicador de Ventas

**Importante:** No ejecutar `next build` en el Droplet de DigitalOcean.
El Droplet tiene 1 GB de RAM y ya corre Disfraces Mary + PostgreSQL.
El artefacto se genera en GitHub Actions y se descarga ya compilado.

---

## Resumen del flujo

```
GitHub push → Actions (ubuntu-latest, Node 20)
                ├── pnpm install
                ├── prisma generate (Linux engine)
                ├── vitest run (129 tests)
                └── next build --standalone
                        ↓
              Artefacto: publicador-standalone-FECHA-SHA.tar.gz
              Checksum:  publicador-standalone-FECHA-SHA.tar.gz.sha256
                        ↓
              [Descargar manualmente al Droplet]
                        ↓
              Droplet: extraer → configurar .env → pm2 start
```

---

## Autorización requerida

| Acción | Estado |
|--------|--------|
| GitHub Actions build | Autorizado — solo lectura + build |
| Descargar artefacto al Droplet | Autorizado |
| Configurar .env en Droplet | Autorizado |
| Migración PostgreSQL producción | **REQUIERE AUTORIZACIÓN EXPLÍCITA** |
| Cambios DNS / Cloudflare | **REQUIERE AUTORIZACIÓN EXPLÍCITA** |
| Reiniciar Disfraces Mary | **REQUIERE AUTORIZACIÓN EXPLÍCITA** |

---

## FASE 1 — Obtener el artefacto

### Opción A — GitHub Actions (recomendado)

```bash
# Desde cualquier máquina con gh CLI autenticado:
gh run list --workflow=build-standalone.yml --limit=5

# Descargar el artefacto del run más reciente:
gh run download <RUN_ID> --name publicador-standalone-<SHA>

# Mover los archivos:
ls -la publicador-standalone-<SHA>/
# → publicador-standalone-FECHA-SHA.tar.gz
# → publicador-standalone-FECHA-SHA.sha256
```

### Opción B — Disparar build manualmente

```bash
# Disparar build de una rama específica:
gh workflow run build-standalone.yml --ref feat/auth-nextauth
gh run list --workflow=build-standalone.yml --limit=1
```

---

## FASE 2 — Verificar checksum (en el Droplet o antes de subir)

```bash
# Verificar integridad del artefacto:
sha256sum -c publicador-standalone-FECHA-SHA.tar.gz.sha256
# → publicador-standalone-FECHA-SHA.tar.gz: OK

# Si falla: el archivo está corrupto — descargar nuevamente.
```

---

## FASE 3 — Preparar directorio en el Droplet

```bash
# Crear estructura de releases versionados (permite rollback):
RELEASE_DIR="/var/www/publicador/releases/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RELEASE_DIR"

# Extraer el artefacto:
tar -xzf publicador-standalone-FECHA-SHA.tar.gz -C "$RELEASE_DIR"

# Verificar que server.js está presente:
ls -la "$RELEASE_DIR/server.js"   # opción A (plana)
# o
ls -la "$RELEASE_DIR/apps/web/server.js"  # opción B (monorepo)

# IMPORTANTE: anotar cuál es la ubicación real
# y actualizar pm2.config.js → script si difiere del actual.
```

---

## FASE 4 — Configurar variables de entorno

```bash
# Crear .env.production en el directorio de release:
# (NO incluir en git — este archivo se configura manualmente en cada release)
cat > "$RELEASE_DIR/.env.production" << 'EOF'
DATABASE_URL=postgresql://USUARIO:PASSWORD@localhost:5432/marketplace
NEXTAUTH_URL=https://manager.disfracesmary.com
NEXTAUTH_SECRET=SECRETO_ALEATORIO_MIN_32_CHARS
DISFRACES_MARY_SYNC_KEY=CLAVE_SEGURA_MIN_32_CHARS
DISFRACES_MARY_API_URL=https://disfracesmary.com/api
NEXT_TELEMETRY_DISABLED=1
NODE_ENV=production
PORT=3001
HOSTNAME=127.0.0.1
EOF

# Verificar que tiene las variables necesarias:
grep -c "=" "$RELEASE_DIR/.env.production"
# Debe mostrar al menos 8

# Proteger el archivo (solo readable por el usuario del servicio):
chmod 600 "$RELEASE_DIR/.env.production"
```

---

## FASE 5 — Migraciones PostgreSQL

**Esta fase requiere autorización explícita previa.**

```bash
# 1. Backup ANTES de cualquier migración:
BACKUP_FILE="/var/backups/publicador-$(date +%Y%m%d-%H%M%S).dump"
pg_dump -Fc -n marketplace -h localhost -U marketplace_user marketplace \
  -f "$BACKUP_FILE"
echo "Backup: $BACKUP_FILE ($(du -sh $BACKUP_FILE | cut -f1))"

# 2. Verificar que el backup existe y no está vacío:
ls -lh "$BACKUP_FILE"

# 3. Ejecutar migraciones (solo si hay cambios de schema):
cd "$RELEASE_DIR"
DATABASE_URL="postgresql://..." npx prisma migrate deploy

# 4. Verificar que las tablas existen:
psql -U marketplace_user -d marketplace -c "\dt marketplace.*"
```

---

## FASE 6 — Activar el nuevo release

```bash
# Apuntar el symlink "current" al nuevo release:
CURRENT_LINK="/var/www/publicador/current"
ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"
ls -la "$CURRENT_LINK"
# → current → /var/www/publicador/releases/FECHA-HORA

# Verificar server.js a través del symlink:
ls -la "$CURRENT_LINK/server.js"
```

---

## FASE 7 — Iniciar / recargar PM2

```bash
# Primera vez (si pm2 no tiene el proceso):
pm2 start /var/www/publicador/deploy/pm2.config.js
pm2 save

# Actualizaciones posteriores (recarga sin downtime):
pm2 reload publicador-web

# Verificar estado:
pm2 show publicador-web
pm2 logs publicador-web --lines 50
```

### Variables de entorno con PM2

PM2 puede cargar el `.env.production` directamente:

```bash
# Opción recomendada: cargar desde archivo .env
pm2 start deploy/pm2.config.js --env production

# O pasar DATABASE_URL directamente como variable de sistema:
export DATABASE_URL="postgresql://..."
pm2 reload publicador-web --update-env
```

---

## FASE 8 — Health checks

```bash
# 1. Proceso vivo:
pm2 show publicador-web | grep -E "status|memory|uptime"

# 2. Respuesta HTTP (desde el Droplet — sin Nginx):
curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/api/auth/session
# Esperar: 200 (JSON de sesión vacía)

# 3. Endpoint protegido retorna 401 sin sesión:
curl -s http://127.0.0.1:3001/api/products | jq .error
# Esperar: "No autenticado. Inicia sesión para continuar."

# 4. Login carga sin error:
curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/login
# Esperar: 200

# 5. Prisma conecta a PostgreSQL:
pm2 logs publicador-web --lines 20 | grep -i "prisma\|database\|error"
# No debe haber errores de conexión

# 6. Disco:
df -h / | awk 'NR==2 {print "Libre:", $4, "Usado:", $5}'
# Debe tener al menos 1 GB libre
```

---

## ROLLBACK al release anterior

```bash
# 1. Listar releases disponibles:
ls -lt /var/www/publicador/releases/ | head -5

# 2. Apuntar a release anterior:
PREV_RELEASE="/var/www/publicador/releases/FECHA-ANTERIOR"
ln -sfn "$PREV_RELEASE" /var/www/publicador/current
pm2 reload publicador-web

# 3. Verificar que el rollback funcionó:
curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3001/api/auth/session
# Esperar: 200

# 4. Si el DB tiene migraciones que no se pueden revertir, restaurar backup:
pg_restore -Fc -n marketplace -h localhost -U marketplace_user \
  -d marketplace "$BACKUP_FILE"
```

---

## Retención de releases

```bash
# Mantener solo los últimos 3 releases para no llenar disco:
ls -dt /var/www/publicador/releases/* | tail -n +4 | xargs rm -rf
```

---

## Nota sobre RAM y OOM

`max_memory_restart: "700M"` en PM2 mide RSS vía `/proc` y **no previene** un OOM kill del kernel si el proceso crece más rápido de lo que PM2 lo detecta.

Para reducir el riesgo en un Droplet de 1 GB:

```bash
# Opción 1 — Swap (recomendado para 1 GB):
fallocate -l 1G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo "/swapfile none swap sw 0 0" >> /etc/fstab

# Opción 2 — Monitorear memoria:
watch -n 5 "free -h && pm2 show publicador-web | grep memory"
```

---

## Checklist de autorización antes del despliegue real

- [ ] Build Linux standalone generado y descargado
- [ ] Autenticación real verificada (login + sesión + 401/403)
- [ ] Migración PostgreSQL ensayada en staging con datos reales
- [ ] Backup de Disfraces Mary (`mysqldump` / `pg_dump`) tomado
- [ ] Almacenamiento de fotografías configurado (volumen / S3)
- [ ] Cloudflare Access configurado para el subdominio
- [ ] Recursos verificados: RAM libre, disco, CPU
- [ ] Autorización explícita de Guille para cada paso de producción
