#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════════
# deploy/deploy-f1-f9.sh
# Despliegue — Evolución completa F1-F9 (commit 3191266)
#
# Migraciones nuevas:
#   20261225100000_add_cost_price_and_price_history
#   20261225110000_add_platform_to_publisher
#   20261225120000_add_publish_queue
#   20261225130000_add_inventory_movements
#   20261225140000_add_low_stock_threshold
#   20261225150000_add_suppliers_and_purchase_orders
#   20261225160000_add_channel_prices_and_commissions
#   20261226000000_add_returns
#
# Uso:
#   docker build -t mm-build -f deploy/Dockerfile.build .
#   docker create --name mm-extract mm-build
#   docker cp mm-extract:/publicador-standalone.tar.gz /tmp/
#   docker rm mm-extract
#   ./deploy/deploy-f1-f9.sh
# ═══════════════════════════════════════════════════════════════════════════════

set -euo pipefail

SSH_HOST="root@64.227.16.133"
SSH_KEY="${HOME}/.ssh/id_ed25519_droplet"
WIN_SSH="/c/Windows/System32/OpenSSH/ssh.exe"
WIN_SCP="/c/Windows/System32/OpenSSH/scp.exe"
SSH="${WIN_SSH} -i ${SSH_KEY} -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -o ServerAliveCountMax=3 ${SSH_HOST}"

APP_DIR="/var/www/publicador"
RELEASES_DIR="${APP_DIR}/releases"
SHARED_ENV="${APP_DIR}/shared/.env.production"
SHARED_UPLOADS="${APP_DIR}/shared/uploads"
APP_PORT="3001"

TIMESTAMP=$(date -u +%Y%m%d-%H%M%S)
SHORT_COMMIT="3191266"
NEW_RELEASE="${RELEASES_DIR}/${TIMESTAMP}-${SHORT_COMMIT}"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'
log()    { echo -e "${CYAN}[$(date +%H:%M:%S)] DEPLOY${NC}  $*"; }
ok()     { echo -e "${GREEN}[$(date +%H:%M:%S)]   OK  ${NC}  $*"; }
err()    { echo -e "${RED}[$(date +%H:%M:%S)] ERROR ${NC}  $*" >&2; }
header() { echo -e "\n${BOLD}${CYAN}╔═══ $* ═══╗${NC}\n"; }

ARTIFACT="/tmp/publicador-standalone.tar.gz"

# ═══════════════════════════════════════════════════════════════════════════════
header "1. Verificación de artefacto local"

if [[ ! -f "$ARTIFACT" ]]; then
  err "No se encontró $ARTIFACT"
  err "Ejecuta primero:"
  err "  docker create --name mm-extract mm-build"
  err "  docker cp mm-extract:/publicador-standalone.tar.gz /tmp/"
  err "  docker rm mm-extract"
  exit 1
fi

SIZE=$(stat -c%s "$ARTIFACT" 2>/dev/null || wc -c < "$ARTIFACT" | tr -d ' ')
ok "Artefacto: $ARTIFACT ($(( SIZE / 1024 / 1024 ))MB)"

# ═══════════════════════════════════════════════════════════════════════════════
header "2. Backup de BD en servidor"

log "Creando backup antes de migraciones..."
${SSH} "pg_dump -U publicador_user publicador_prod | gzip > /var/www/publicador/backups/pre-f1f9-\$(date +%Y%m%d%H%M%S).sql.gz"
ok "Backup creado"

# ═══════════════════════════════════════════════════════════════════════════════
header "3. Subir artefacto al servidor"

log "Subiendo via SCP..."
${WIN_SCP} -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${ARTIFACT}" "${SSH_HOST}:/tmp/publicador-standalone.tar.gz"
ok "Artefacto subido"

# ═══════════════════════════════════════════════════════════════════════════════
header "4. Crear nuevo release en servidor"

log "Creando directorio ${NEW_RELEASE}..."
${SSH} "mkdir -p '${NEW_RELEASE}' && cd '${NEW_RELEASE}' && tar -xzf /tmp/publicador-standalone.tar.gz && rm /tmp/publicador-standalone.tar.gz"
ok "Release extraído"

# Symlink .env.production y uploads
log "Configurando symlinks..."
${SSH} "ln -sf '${SHARED_ENV}' '${NEW_RELEASE}/.env.production' && ln -sf '${SHARED_UPLOADS}' '${NEW_RELEASE}/uploads'"
ok "Symlinks configurados"

# ═══════════════════════════════════════════════════════════════════════════════
header "5. Aplicar migraciones"

log "Copiando directorio prisma al release..."
${WIN_SCP} -i "${SSH_KEY}" -o StrictHostKeyChecking=no -r \
  "C:/Users/Trueno/orca/workspaces/Trueno/Publicador-de-ventas/marketplace-manager/apps/web/prisma" \
  "${SSH_HOST}:${NEW_RELEASE}/prisma-deploy"
ok "Prisma copiado"

log "Ejecutando prisma migrate deploy..."
${SSH} "cd '${NEW_RELEASE}' && export DATABASE_URL=\$(grep DATABASE_URL .env.production | cut -d= -f2-) && npx prisma migrate deploy --schema=prisma-deploy/schema.prisma"
ok "Migraciones aplicadas"

# ═══════════════════════════════════════════════════════════════════════════════
header "6. Cambiar symlink y reiniciar PM2"

PREV_RELEASE=$(${SSH} "readlink -f '${APP_DIR}/current'" || echo "")
log "Release anterior: ${PREV_RELEASE}"

${SSH} "ln -sfn '${NEW_RELEASE}' '${APP_DIR}/current'"
ok "Symlink actualizado → ${NEW_RELEASE}"

PM2_APP=$(${SSH} "pm2 jlist 2>/dev/null | node -e \"process.stdin.on('data',d=>{const a=JSON.parse(d);const p=a.find(x=>x.pm2_env.PORT=='${APP_PORT}'||x.name.includes('publicador'));console.log(p?p.name:'')})\" 2>/dev/null || echo ''")
if [[ -n "$PM2_APP" ]]; then
  log "Reiniciando PM2 app: ${PM2_APP}..."
  ${SSH} "pm2 restart '${PM2_APP}'"
else
  log "Iniciando con PM2..."
  ${SSH} "cd '${APP_DIR}/current' && PORT=${APP_PORT} NODE_ENV=production pm2 start server.js --name publicador-web"
fi

# ═══════════════════════════════════════════════════════════════════════════════
header "7. Health check"

log "Esperando 5s para startup..."
sleep 5

HTTP_STATUS=$(${SSH} "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${APP_PORT}/api/auth/session" || echo "000")
if [[ "$HTTP_STATUS" == "200" ]]; then
  ok "Health check OK — HTTP $HTTP_STATUS"
else
  err "Health check FALLO — HTTP $HTTP_STATUS"
  if [[ -n "$PREV_RELEASE" ]]; then
    err "Rollback a release anterior..."
    ${SSH} "ln -sfn '${PREV_RELEASE}' '${APP_DIR}/current' && pm2 restart '${PM2_APP}'"
    err "Rollback completado"
  fi
  exit 1
fi

# ═══════════════════════════════════════════════════════════════════════════════
header "DEPLOY COMPLETADO"

echo -e "${GREEN}${BOLD}"
echo "  Release: ${NEW_RELEASE}"
echo "  Commit:  ${SHORT_COMMIT}"
echo "  URL:     https://manager.disfracesmary.com"
echo -e "${NC}"
