#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════════
# deploy/deploy-staging.sh
# Despliegue de STAGING — Publicador de Ventas
#
# ⚠️  ENTORNO DE STAGING — no afecta producción.
#
# Diferencias respecto a deploy-mobile-api.sh (producción):
#   - Acepta cualquier rama feat/* (no fuerza origin/main)
#   - APP_DIR:   /var/www/publicador-staging
#   - APP_PORT:  3002
#   - DB_NAME:   publicador_staging
#   - PM2_APP:   publicador-staging
#   - SHARED_ENV: .env.staging
#   - Protecciones explícitas para impedir operar sobre publicador_prod
#     o sobre el proceso PM2 de producción
#
# REQUIERE:
#   - gh CLI autenticado (gh auth status)
#   - SSH agent con id_ed25519_droplet
#   - Base de datos publicador_staging creada en el servidor
#   - Proceso publicador-staging iniciado al menos una vez manualmente
#   - Nginx staging configurado y activo
#
# Uso:
#   chmod +x deploy/deploy-staging.sh
#   ./deploy/deploy-staging.sh --branch feat/mobile-catalog
#   ./deploy/deploy-staging.sh --branch feat/mobile-catalog --migration 20261201000000_add_product_season
# ═══════════════════════════════════════════════════════════════════════════════

set -euo pipefail

# ─── ARGUMENTOS ───────────────────────────────────────────────────────────────
BRANCH=""
EXPECTED_MIGRATION=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --branch)      BRANCH="$2";            shift 2 ;;
    --migration)   EXPECTED_MIGRATION="$2"; shift 2 ;;
    *) echo "Argumento desconocido: $1" >&2; exit 1 ;;
  esac
done

if [[ -z "$BRANCH" ]]; then
  echo "ERROR: --branch requerido. Ejemplo: --branch feat/mobile-catalog" >&2
  exit 1
fi

# ─── CONFIGURACIÓN STAGING ────────────────────────────────────────────────────
SSH_HOST="root@64.227.16.133"
SSH_KEY="${HOME}/.ssh/id_ed25519_droplet"
WIN_SSH="/c/Windows/System32/OpenSSH/ssh.exe"
WIN_SCP="/c/Windows/System32/OpenSSH/scp.exe"
SSH="${WIN_SSH} -i ${SSH_KEY} -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -o ServerAliveCountMax=3 ${SSH_HOST}"

GITHUB_REPO="guillecha33/marketplace-manager"

APP_DIR="/var/www/publicador-staging"
RELEASES_DIR="${APP_DIR}/releases"
SHARED_ENV="${APP_DIR}/shared/.env.staging"
SHARED_UPLOADS="${APP_DIR}/shared/uploads"
PM2_APP="publicador-staging"
APP_PORT="3002"

DB_NAME="publicador_staging"

TIMESTAMP=$(date -u +%Y%m%d-%H%M%S)

# ─── COLORES ──────────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

log()    { echo -e "${CYAN}[$(date +%H:%M:%S)] STAGING${NC}  $*"; }
ok()     { echo -e "${GREEN}[$(date +%H:%M:%S)]   OK   ${NC}  $*"; }
warn()   { echo -e "${YELLOW}[$(date +%H:%M:%S)]  WARN  ${NC}  $*"; }
err()    { echo -e "${RED}[$(date +%H:%M:%S)] ERROR ${NC}  $*" >&2; }
header() { echo -e "\n${BOLD}${CYAN}╔═══ $* ═══╗${NC}\n"; }

LOCAL_WORK_DIR="/tmp/publicador-staging-${TIMESTAMP}"
cleanup_local() { rm -rf "${LOCAL_WORK_DIR}" 2>/dev/null || true; }
trap cleanup_local EXIT
mkdir -p "${LOCAL_WORK_DIR}"

# ══════════════════════════════════════════════════════════════════════════════
# GUARD 0 — PROTECCIONES CONTRA PRODUCCIÓN
# Verificaciones tempranas que impiden tocar producción por accidente.
# ══════════════════════════════════════════════════════════════════════════════
header "GUARD — Verificaciones de seguridad"

# DB_NAME no puede contener "prod"
if [[ "${DB_NAME}" == *"prod"* ]]; then
  err "GUARD ACTIVADO: DB_NAME='${DB_NAME}' contiene 'prod'."
  err "Este script solo puede operar sobre bases de datos de staging."
  err "Si esto es un error de configuración, edita DB_NAME en el script."
  exit 1
fi
ok "DB_NAME=${DB_NAME} — no es producción"

# APP_DIR no puede ser /var/www/publicador (sin -staging)
if [[ "${APP_DIR}" == "/var/www/publicador" ]] || [[ "${APP_DIR}" == "/var/www/publicador/" ]]; then
  err "GUARD ACTIVADO: APP_DIR='${APP_DIR}' apunta al directorio de producción."
  exit 1
fi
ok "APP_DIR=${APP_DIR} — no es producción"

# PM2_APP no puede coincidir con nombre de producción
if [[ "${PM2_APP}" == "publicador" ]] || [[ "${PM2_APP}" == "publicador-web" ]]; then
  err "GUARD ACTIVADO: PM2_APP='${PM2_APP}' coincide con un nombre de proceso de producción."
  exit 1
fi
ok "PM2_APP=${PM2_APP} — no es producción"

# APP_PORT no puede ser 3001 (producción)
if [[ "${APP_PORT}" == "3001" ]]; then
  err "GUARD ACTIVADO: APP_PORT=3001 es el puerto de producción."
  exit 1
fi
ok "APP_PORT=${APP_PORT} — no es el puerto de producción"

# La rama no debe ser main o master
if [[ "${BRANCH}" == "main" ]] || [[ "${BRANCH}" == "master" ]]; then
  err "GUARD: deploy-staging.sh no opera sobre '${BRANCH}'."
  err "Para desplegar producción usa deploy-mobile-api.sh."
  exit 1
fi
ok "Rama='${BRANCH}' — no es main/master"

# ══════════════════════════════════════════════════════════════════════════════
# A. VALIDACIÓN DE CI Y ARTEFACTO
# ══════════════════════════════════════════════════════════════════════════════
header "A. CI — Verificando build exitoso en '${BRANCH}'"

log "Buscando el run más reciente exitoso de build-standalone.yml en ${BRANCH}..."

GH_RUN_ID=$(gh run list \
  --repo "${GITHUB_REPO}" \
  --branch "${BRANCH}" \
  --workflow "Build Standalone" \
  --status success \
  --limit 1 \
  --json databaseId \
  --jq '.[0].databaseId' \
  2>/dev/null || true)

GH_RUN_SHA=$(gh run list \
  --repo "${GITHUB_REPO}" \
  --branch "${BRANCH}" \
  --workflow "Build Standalone" \
  --status success \
  --limit 1 \
  --json headSha \
  --jq '.[0].headSha[:8]' \
  2>/dev/null || true)

if [[ -z "${GH_RUN_ID}" ]]; then
  err "No se encontró ningún run exitoso de build-standalone.yml en la rama '${BRANCH}'"
  err "Verifica en: https://github.com/${GITHUB_REPO}/actions"
  err "El CI puede estar aún ejecutándose o no haber corrido para esta rama."
  exit 1
fi
ok "Run CI encontrado: ${GH_RUN_ID} (commit: ${GH_RUN_SHA:-desconocido})"

SHORT_COMMIT="${GH_RUN_SHA}"
NEW_RELEASE="${RELEASES_DIR}/${TIMESTAMP}-${SHORT_COMMIT}"

# ══════════════════════════════════════════════════════════════════════════════
# B–D. ARTEFACTO → NUEVO RELEASE
# ══════════════════════════════════════════════════════════════════════════════
header "B-D. Artefacto CI → nuevo release staging"

log "Descargando artefacto del run ${GH_RUN_ID}..."
gh run download "${GH_RUN_ID}" \
  --repo "${GITHUB_REPO}" \
  --dir "${LOCAL_WORK_DIR}/artifact"

ARTIFACT_TAR=$(find "${LOCAL_WORK_DIR}/artifact" -name "*.tar.gz" | head -1)
ARTIFACT_SHA=$(find "${LOCAL_WORK_DIR}/artifact" -name "*.sha256" | head -1)

if [[ -z "${ARTIFACT_TAR}" ]]; then
  err "No se encontró ningún .tar.gz en el artefacto descargado."
  ls -la "${LOCAL_WORK_DIR}/artifact/"
  exit 1
fi
ok "Artefacto: $(basename "${ARTIFACT_TAR}")"

log "Verificando checksum SHA-256..."
EXPECTED_HASH=$(awk '{print $1}' "${ARTIFACT_SHA}")
ACTUAL_HASH=$(sha256sum "${ARTIFACT_TAR}" | awk '{print $1}')
if [[ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]]; then
  err "Checksum SHA-256 no coincide. El artefacto puede estar corrupto."
  exit 1
fi
ok "Checksum verificado (${ACTUAL_HASH:0:16}...)"

REMOTE_TMP="/tmp/publicador-staging-artifact-${TIMESTAMP}.tar.gz"
log "Transfiriendo al servidor..."
"${WIN_SCP}" -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${ARTIFACT_TAR}" "${SSH_HOST}:${REMOTE_TMP}"
ok "Artefacto en servidor: ${REMOTE_TMP}"

log "Extrayendo en ${NEW_RELEASE}..."
${SSH} "mkdir -p '${NEW_RELEASE}'"
${SSH} "tar -xzf '${REMOTE_TMP}' -C '${NEW_RELEASE}'"
${SSH} "rm -f '${REMOTE_TMP}'"
ok "Release extraído"

# Validar server.js
SERVER_JS=$(${SSH} "find '${NEW_RELEASE}' -name 'server.js' -not -path '*/node_modules/*' | head -1" || true)
if [[ -z "${SERVER_JS}" ]]; then
  err "server.js no encontrado en el release."
  exit 1
fi
ok "server.js: ${SERVER_JS}"

${SSH} "test -d '${NEW_RELEASE}/.next/static'" || { err ".next/static no encontrado"; exit 1; }
${SSH} "test -d '${NEW_RELEASE}/public'"       || { err "public/ no encontrado"; exit 1; }
ok "Assets estáticos presentes"

# Symlink de uploads (staging independiente)
log "Configurando symlink de uploads de staging..."
${SSH} "
  mkdir -p '${SHARED_UPLOADS}'
  mkdir -p '${NEW_RELEASE}/public'
  if [ -d '${NEW_RELEASE}/public/uploads' ] && [ ! -L '${NEW_RELEASE}/public/uploads' ]; then
    rm -rf '${NEW_RELEASE}/public/uploads'
  fi
  ln -sfn '${SHARED_UPLOADS}' '${NEW_RELEASE}/public/uploads'
  echo 'Symlink uploads staging: OK'
"
ok "Uploads enlazados a ${SHARED_UPLOADS}"

# ══════════════════════════════════════════════════════════════════════════════
# E–F. MIGRACIONES (solo si se especificó --migration)
# ══════════════════════════════════════════════════════════════════════════════

if [[ -n "${EXPECTED_MIGRATION}" ]]; then
  header "E-F. Migraciones en ${DB_NAME}"

  TEMP_REPO="/tmp/publicador-staging-prisma-${TIMESTAMP}"
  PRISMA_VERSION_EXACT="6.19.3"
  PRISMA_TOOL_DIR="/tmp/prisma-tool-staging-${TIMESTAMP}"

  LOCAL_REPO_TAR="${LOCAL_WORK_DIR}/repo.tar.gz"
  log "Empaquetando schema Prisma desde commit ${SHORT_COMMIT}..."
  git archive "${GH_RUN_SHA}" -- marketplace-manager 2>/dev/null | gzip > "${LOCAL_REPO_TAR}" || {
    # Fallback: usar HEAD del repo local si el SHA exacto no está disponible
    warn "No se encontró el commit ${SHORT_COMMIT} localmente. Usando HEAD."
    git archive HEAD -- marketplace-manager | gzip > "${LOCAL_REPO_TAR}"
  }

  REMOTE_REPO_TAR="/tmp/publicador-staging-repo-${TIMESTAMP}.tar.gz"
  "${WIN_SCP}" -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${LOCAL_REPO_TAR}" "${SSH_HOST}:${REMOTE_REPO_TAR}"

  ${SSH} "
    rm -rf '${TEMP_REPO}'
    mkdir -p '${TEMP_REPO}'
    tar -xzf '${REMOTE_REPO_TAR}' -C '${TEMP_REPO}'
    rm -f '${REMOTE_REPO_TAR}'
    test -f '${TEMP_REPO}/marketplace-manager/apps/web/prisma/schema.prisma' || {
      echo 'ERROR: schema.prisma no encontrado'
      exit 1
    }
    echo 'Schema Prisma extraído'
  "
  ok "Repositorio extraído en ${TEMP_REPO}"

  ${SSH} "
    mkdir -p '${PRISMA_TOOL_DIR}'
    cd '${PRISMA_TOOL_DIR}'
    npm install 'prisma@${PRISMA_VERSION_EXACT}' --no-save --loglevel=error 2>&1 | tail -3
    test -f '${PRISMA_TOOL_DIR}/node_modules/.bin/prisma' || {
      echo 'ERROR: binario de prisma no instalado'
      exit 1
    }
    echo 'Prisma instalado'
  "
  ok "Prisma ${PRISMA_VERSION_EXACT} disponible"

  PRISMA_BIN="${PRISMA_TOOL_DIR}/node_modules/.bin/prisma"

  log "Verificando migraciones pendientes en ${DB_NAME}..."
  PRISMA_STATUS_TMP="/tmp/prisma-staging-status-${TIMESTAMP}"
  ${SSH} "bash -c '
    set -a
    source ${SHARED_ENV}
    # GUARD: rechazar si DATABASE_URL apunta a publicador_prod
    if echo \"\$DATABASE_URL\" | grep -q \"publicador_prod\"; then
      echo \"GUARD: DATABASE_URL apunta a publicador_prod — abortando\"
      exit 1
    fi
    set +a
    cd ${TEMP_REPO}/marketplace-manager/apps/web
    ${PRISMA_BIN} migrate status --schema prisma/schema.prisma \
      > ${PRISMA_STATUS_TMP}.out 2>&1
    echo \$? > ${PRISMA_STATUS_TMP}.exit
  '"
  MIGRATE_STATUS=$(${SSH} "cat ${PRISMA_STATUS_TMP}.out 2>/dev/null || true")
  MIGRATE_STATUS_EXIT=$(${SSH} "cat ${PRISMA_STATUS_TMP}.exit 2>/dev/null || echo 1")
  ${SSH} "rm -f ${PRISMA_STATUS_TMP}.out ${PRISMA_STATUS_TMP}.exit"

  echo "--- Prisma migrate status (staging) ---"
  echo "${MIGRATE_STATUS}" | grep -viE "postgresql://|mysql://|mongodb://" || true
  echo "--- Fin status (exit: ${MIGRATE_STATUS_EXIT}) ---"

  if [[ "${MIGRATE_STATUS_EXIT}" -ne 0 ]]; then
    if ! echo "${MIGRATE_STATUS}" | grep -q "Following migration"; then
      err "prisma migrate status falló (no staging_prod comprometido)"
      ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"
      exit 1
    fi
  fi

  # prisma migrate deploy es idempotente: aplica pendientes y salta ya aplicadas.
  # Verificar que la migración esperada esté en el historial (pendiente o aplicada).
  ALREADY_APPLIED=$(echo "${MIGRATE_STATUS}" | grep -c "${EXPECTED_MIGRATION}" || true)
  PENDING_NAME=$(echo "${MIGRATE_STATUS}" | grep -oE "[0-9]{14}_[a-z_]+" | tail -1 || true)

  if echo "${MIGRATE_STATUS}" | grep -q "Database schema is up to date"; then
    # Verificar en _prisma_migrations que la migración esperada está registrada
    MIG_APPLIED=$(${SSH} "sudo -u postgres psql '${DB_NAME}' -tAc \
      \"SELECT count(*) FROM _prisma_migrations WHERE migration_name='${EXPECTED_MIGRATION}' AND finished_at IS NOT NULL;\" \
      2>/dev/null || echo 0")
    if [[ "${MIG_APPLIED}" -gt 0 ]]; then
      ok "Migración ${EXPECTED_MIGRATION} ya aplicada (registrada en _prisma_migrations)"
    else
      warn "DB up to date pero '${EXPECTED_MIGRATION}' no está en _prisma_migrations"
      ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"
      exit 1
    fi
  elif [[ "${PENDING_NAME}" != "${EXPECTED_MIGRATION}" ]]; then
    warn "Migración pendiente '${PENDING_NAME:-ninguna}' no coincide con '${EXPECTED_MIGRATION}'"
    ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"
    exit 1
  else
    ok "Migración pendiente detectada: ${EXPECTED_MIGRATION}"
  fi

  log "Aplicando migración en ${DB_NAME} (idempotente)..."
  PRISMA_DEPLOY_TMP="/tmp/prisma-staging-deploy-${TIMESTAMP}"
  ${SSH} "bash -c '
    set -a
    source ${SHARED_ENV}
    if echo \"\$DATABASE_URL\" | grep -q \"publicador_prod\"; then
      echo \"GUARD: DATABASE_URL apunta a publicador_prod — abortando\"
      exit 1
    fi
    set +a
    cd ${TEMP_REPO}/marketplace-manager/apps/web
    ${PRISMA_BIN} migrate deploy --schema prisma/schema.prisma \
      > ${PRISMA_DEPLOY_TMP}.out 2>&1
    echo \$? > ${PRISMA_DEPLOY_TMP}.exit
  '"
  MIGRATE_OUTPUT=$(${SSH} "cat ${PRISMA_DEPLOY_TMP}.out 2>/dev/null || true")
  MIGRATE_EXIT=$(${SSH} "cat ${PRISMA_DEPLOY_TMP}.exit 2>/dev/null || echo 1")
  ${SSH} "rm -f ${PRISMA_DEPLOY_TMP}.out ${PRISMA_DEPLOY_TMP}.exit"

  echo "--- Prisma migrate deploy (staging) ---"
  echo "${MIGRATE_OUTPUT}" | grep -viE "postgresql://|mysql://|mongodb://" || true
  echo "--- Fin deploy (exit: ${MIGRATE_EXIT}) ---"

  if [[ "${MIGRATE_EXIT}" -ne 0 ]]; then
    err "prisma migrate deploy falló (exit ${MIGRATE_EXIT})"
    ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"
    exit 1
  fi
  ok "Migración verificada en ${DB_NAME}"

  ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"

else
  warn "Sin --migration: se omite la fase de migraciones."
fi

# ══════════════════════════════════════════════════════════════════════════════
# G. CAMBIO ATÓMICO DEL SYMLINK (staging)
# ══════════════════════════════════════════════════════════════════════════════
header "G. Cambio atómico del symlink staging"

PREV_RELEASE=$(${SSH} "readlink -f '${APP_DIR}/current' 2>/dev/null" || true)
[[ -n "${PREV_RELEASE}" ]] && ok "Release anterior staging: ${PREV_RELEASE}" || warn "No hay release anterior en staging (primer deploy)"

# Enlazar .env.staging al nuevo release
log "Enlazando .env.staging al nuevo release..."
${SSH} "
  test -f '${SHARED_ENV}' || {
    echo 'ERROR: ${SHARED_ENV} no existe. Crea el archivo antes de desplegar.'
    exit 1
  }
  ln -sf '${SHARED_ENV}' '${NEW_RELEASE}/.env.production'
  echo '.env.staging enlazado'
"
ok ".env.staging → ${SHARED_ENV}"

TEMP_LINK="${APP_DIR}/current-new-${TIMESTAMP}"
${SSH} "
  ln -s '${NEW_RELEASE}' '${TEMP_LINK}'
  mv -T '${TEMP_LINK}' '${APP_DIR}/current'
  ACTIVE=\$(readlink -f '${APP_DIR}/current')
  if [ \"\$ACTIVE\" != '${NEW_RELEASE}' ]; then
    echo 'ERROR: symlink no apunta al nuevo release'
    exit 1
  fi
  echo \"Symlink OK: current → \$ACTIVE\"
"
ok "Symlink staging actualizado"

# ══════════════════════════════════════════════════════════════════════════════
# H. REINICIO DE PM2 STAGING
# ══════════════════════════════════════════════════════════════════════════════
header "H. Reinicio de PM2 staging"

# Subir el config de PM2 al shared del servidor (el artefacto no incluye deploy/)
log "Copiando pm2-staging.config.js al servidor..."
"${WIN_SCP}" -i "${SSH_KEY}" -o StrictHostKeyChecking=no \
  "deploy/pm2-staging.config.js" "${SSH_HOST}:${APP_DIR}/shared/pm2-staging.config.js"
ok "pm2-staging.config.js → ${APP_DIR}/shared/"

log "Iniciando o reiniciando ${PM2_APP}..."
${SSH} "
  if pm2 describe '${PM2_APP}' > /dev/null 2>&1; then
    pm2 restart '${PM2_APP}'
    echo 'PM2 restart OK'
  else
    pm2 start '${APP_DIR}/shared/pm2-staging.config.js'
    echo 'PM2 start OK (primer deploy)'
  fi
" || {
  err "pm2 start/restart falló para ${PM2_APP}"
  exit 1
}
sleep 5

PM2_STATUS=$(${SSH} "pm2 jlist 2>/dev/null | python3 -c \"
import json, sys
procs = json.load(sys.stdin)
found = [p for p in procs if p['name'] == '${PM2_APP}']
print(found[0]['pm2_env']['status'] if found else 'not_found')
\" 2>/dev/null" || echo "unknown")

if [[ "${PM2_STATUS}" != "online" ]]; then
  err "PM2 staging no está online (estado: ${PM2_STATUS})"
  ${SSH} "pm2 logs '${PM2_APP}' --lines 20 --nostream 2>&1 || true"
  exit 1
fi
ok "PM2 ${PM2_APP}: online"

# ══════════════════════════════════════════════════════════════════════════════
# I. HEALTH CHECK STAGING
# ══════════════════════════════════════════════════════════════════════════════
header "I. Health check HTTP staging (puerto ${APP_PORT})"

STARTED=0
for i in $(seq 1 20); do
  sleep 1
  HTTP_CODE=$(${SSH} "curl -s --max-time 2 \
    -H 'Host: staging.manager.disfracesmary.com' \
    -o /dev/null -w '%{http_code}' \
    'http://127.0.0.1:${APP_PORT}/api/auth/session' 2>/dev/null || echo '000'")
  if [[ "${HTTP_CODE}" =~ ^(200|401)$ ]]; then
    STARTED=1
    ok "Servidor staging listo en ${i}s (HTTP ${HTTP_CODE})"
    break
  fi
done

if [[ "${STARTED}" -eq 0 ]]; then
  err "Servidor staging no respondió en 20s"
  ${SSH} "pm2 logs '${PM2_APP}' --lines 20 --nostream 2>&1 || true"
  exit 1
fi

# Verificar /api/mobile/products
MOBILE_RESPONSE=$(${SSH} "curl -si --max-time 5 \
  -H 'Host: staging.manager.disfracesmary.com' \
  'http://127.0.0.1:${APP_PORT}/api/mobile/products' 2>/dev/null || true")
MOBILE_CODE=$(echo "${MOBILE_RESPONSE}" | head -1 | grep -oP '\d{3}' | head -1 || echo "000")
MOBILE_CT=$(echo "${MOBILE_RESPONSE}" | grep -i '^content-type:' | head -1 | tr -d '\r' || true)

log "  /api/mobile/products → HTTP ${MOBILE_CODE} | ${MOBILE_CT:-sin content-type}"

if [[ "${MOBILE_CODE}" == "401" ]] && echo "${MOBILE_CT}" | grep -qi "application/json"; then
  ok "GET /api/mobile/products → 401 JSON (autenticación requerida — correcto)"
elif [[ "${MOBILE_CODE}" == "404" ]]; then
  err "/api/mobile/products → 404. La ruta no está registrada en este build."
  exit 1
elif [[ "${MOBILE_CODE}" == "200" ]]; then
  err "ALERTA: /api/mobile/products accesible sin token (HTTP 200)"
  exit 1
else
  warn "/api/mobile/products → ${MOBILE_CODE} (revisar manualmente)"
fi

# Verificar nuevos endpoints de F3.3
for ENDPOINT in "seasons" "statuses"; do
  CODE=$(${SSH} "curl -s --max-time 3 \
    -H 'Host: staging.manager.disfracesmary.com' \
    -o /dev/null -w '%{http_code}' \
    'http://127.0.0.1:${APP_PORT}/api/mobile/${ENDPOINT}' 2>/dev/null || echo '000'")
  if [[ "${CODE}" == "401" ]]; then
    ok "GET /api/mobile/${ENDPOINT} → 401 (autenticado — correcto)"
  else
    warn "GET /api/mobile/${ENDPOINT} → ${CODE} (revisar)"
  fi
done

log "Logs PM2 staging (últimas 15 líneas)..."
${SSH} "pm2 logs '${PM2_APP}' --lines 15 --nostream 2>&1 || true"

# ══════════════════════════════════════════════════════════════════════════════
# RESUMEN
# ══════════════════════════════════════════════════════════════════════════════
echo -e "\n${BOLD}${GREEN}"
echo "╔══════════════════════════════════════════════════════╗"
echo "║      STAGING DESPLEGADO EXITOSAMENTE                 ║"
echo "╠══════════════════════════════════════════════════════╣"
printf "║  %-20s %-30s ║\n" "Rama:"              "${BRANCH}"
printf "║  %-20s %-30s ║\n" "Commit:"            "${SHORT_COMMIT:-desconocido}"
printf "║  %-20s %-30s ║\n" "Release:"           "${TIMESTAMP}-${SHORT_COMMIT}"
printf "║  %-20s %-30s ║\n" "Base de datos:"     "${DB_NAME}"
printf "║  %-20s %-30s ║\n" "Puerto:"            "${APP_PORT}"
printf "║  %-20s %-30s ║\n" "PM2:"               "${PM2_APP} (online)"
[[ -n "${EXPECTED_MIGRATION}" ]] && \
printf "║  %-20s %-30s ║\n" "Migración:"         "${EXPECTED_MIGRATION}"
echo "╚══════════════════════════════════════════════════════╝"
echo -e "${NC}"
echo "Verifica externamente (requiere DNS y Nginx activos):"
echo "  curl -si https://staging.manager.disfracesmary.com/api/mobile/statuses"
echo ""
echo "Para el backfill de temporadas (dry-run primero):"
echo "  npx tsx marketplace-manager/apps/web/prisma/backfill-seasons.ts --dry-run"
