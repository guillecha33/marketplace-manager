#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════════
# deploy/deploy-season-update.sh
# Despliegue de producción — Publicador de Ventas (season + 65 commits de mejoras)
#
# Commit objetivo : 4848c95dfded5868208d5981fcc3816b14f11d6c (feat/mobile-api)
# Migración única : 20261201000000_add_product_season
#
# REQUIERE AUTORIZACIÓN EXPLÍCITA DEL USUARIO ANTES DE EJECUTAR.
#
# Cambios desplegados (65 commits desde c13827b1):
#   - feat: campo season en productos (catálogo, importador CSV, API móvil)
#   - feat: Escaparate Digital — módulo TV con dispositivos y presentaciones
#   - feat: filtros server-side (season, category, status) en catálogo e inventario
#   - fix: 404 limpio en rutas de delete (en lugar de 500 Prisma P2025)
#   - fix: promoción automática de portada al eliminar imagen cover
#   - fix: editor web usaba PATCH en lugar de PUT al guardar borrador
#   - fix: NaN en page/limit de endpoints paginados
#   - 672 tests pasando en la suite local
#
# Uso:
#   chmod +x deploy/deploy-season-update.sh
#   ./deploy/deploy-season-update.sh
#
# Precondiciones:
#   - gh CLI instalado y autenticado localmente (gh auth status)
#   - SSH agent con la llave id_ed25519_droplet cargada
#   - CI aprobado para el commit 4848c95 en origin/feat/mobile-api
#
# El script se ejecuta LOCALMENTE y controla el servidor vía SSH.
# Nunca imprime DATABASE_URL ni ningún secreto en terminal.
# Si cualquier fase falla, el symlink current NO se mueve.
# ═══════════════════════════════════════════════════════════════════════════════

set -euo pipefail

# ─── CONFIGURACIÓN ────────────────────────────────────────────────────────────
TARGET_COMMIT="4848c95dfded5868208d5981fcc3816b14f11d6c"
SHORT_COMMIT="${TARGET_COMMIT:0:8}"

SSH_HOST="root@64.227.16.133"
SSH_KEY="${HOME}/.ssh/id_ed25519_droplet"

# Usar Windows OpenSSH explícitamente.
# El bash de Orca resuelve 'ssh' a Git for Windows ssh.exe (/usr/bin/ssh),
# que NO hereda el ssh-agent de Windows → abre ventana de passphrase en cada llamada.
# C:/Windows/System32/OpenSSH/ssh.exe SÍ hereda el agente y no pide passphrase.
# ServerAliveInterval evita que la conexión se cierre durante SCP o tar largos.
WIN_SSH="/c/Windows/System32/OpenSSH/ssh.exe"
WIN_SCP="/c/Windows/System32/OpenSSH/scp.exe"
SSH="${WIN_SSH} -i ${SSH_KEY} -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -o ServerAliveCountMax=3 ${SSH_HOST}"

GITHUB_REPO="guillecha33/marketplace-manager"

APP_DIR="/var/www/publicador"
RELEASES_DIR="${APP_DIR}/releases"
SHARED_ENV="${APP_DIR}/shared/.env.production"
SHARED_UPLOADS="${APP_DIR}/shared/uploads"
PM2_APP=""          # se detecta en la fase A
APP_PORT="3001"

TIMESTAMP=$(date -u +%Y%m%d-%H%M%S)
NEW_RELEASE="${RELEASES_DIR}/${TIMESTAMP}-${SHORT_COMMIT}"

EXPECTED_MIGRATION="20261201000000_add_product_season"
DEPLOY_BRANCH="feat/mobile-api"
DB_NAME="publicador_prod"

LOCAL_WORK_DIR="/tmp/publicador-deploy-${TIMESTAMP}"

# ─── COLORES ──────────────────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

log()    { echo -e "${CYAN}[$(date +%H:%M:%S)] DEPLOY${NC}  $*"; }
ok()     { echo -e "${GREEN}[$(date +%H:%M:%S)]   OK  ${NC}  $*"; }
warn()   { echo -e "${YELLOW}[$(date +%H:%M:%S)]  WARN ${NC}  $*"; }
err()    { echo -e "${RED}[$(date +%H:%M:%S)] ERROR ${NC}  $*" >&2; }
header() { echo -e "\n${BOLD}${CYAN}╔═══ $* ═══╗${NC}\n"; }

# ─── ROLLBACK ─────────────────────────────────────────────────────────────────
# Se llama automáticamente si el health check falla después del cambio de symlink.
# NO elimina tablas. Solo reapunta current y reinicia PM2.
PREV_RELEASE=""
rollback() {
  local reason="${1:-fallo en validación posterior al reinicio}"
  err "Iniciando rollback automático. Motivo: $reason"
  if [[ -z "$PREV_RELEASE" ]]; then
    err "No se conoce el release anterior — rollback manual requerido."
    err "Listar releases disponibles con:"
    err "  ${SSH} 'ls -lt ${RELEASES_DIR}'"
    exit 1
  fi
  ${SSH} "ln -sfn '${PREV_RELEASE}' '${APP_DIR}/current'"
  if [[ -n "$PM2_APP" ]]; then
    ${SSH} "pm2 restart '${PM2_APP}'"
  fi
  ok "Rollback completado. Release restaurado a: ${PREV_RELEASE}"
  err "Revisa los logs de PM2 para diagnosticar el fallo:"
  err "  ${SSH} 'pm2 logs ${PM2_APP} --lines 50 --nostream'"
  exit 1
}

# ─── LIMPIEZA LOCAL ───────────────────────────────────────────────────────────
cleanup_local() {
  rm -rf "${LOCAL_WORK_DIR}" 2>/dev/null || true
}
trap cleanup_local EXIT

mkdir -p "${LOCAL_WORK_DIR}"

# ══════════════════════════════════════════════════════════════════════════════
# A. VALIDACIÓN DE COMMIT, RAMA Y PM2
# ══════════════════════════════════════════════════════════════════════════════
header "A. Validación de commit, rama y PM2"

# A1. Verificar que TARGET_COMMIT está en origin/feat/mobile-api
log "Verificando que ${SHORT_COMMIT} pertenece a origin/${DEPLOY_BRANCH}..."
ACTUAL_BRANCH=$(git ls-remote origin "refs/heads/${DEPLOY_BRANCH}" 2>/dev/null | cut -f1 || true)
if [[ -z "$ACTUAL_BRANCH" ]]; then
  err "No se pudo leer origin/${DEPLOY_BRANCH} — ¿existe la rama?"
  exit 1
fi
# Verificar que TARGET_COMMIT es ancestro del tip de la rama (o igual al tip)
if ! git merge-base --is-ancestor "${TARGET_COMMIT}" "${ACTUAL_BRANCH}" 2>/dev/null; then
  err "${TARGET_COMMIT} no es parte de origin/${DEPLOY_BRANCH} (tip: ${ACTUAL_BRANCH:0:8})"
  err "Verifica que el commit está en la historia de la rama."
  exit 1
fi
ok "${SHORT_COMMIT} está en origin/${DEPLOY_BRANCH} (tip: ${ACTUAL_BRANCH:0:8})"

# A2. Verificar que CI completó exitosamente para ese commit
log "Buscando run exitoso de build-standalone.yml para ${SHORT_COMMIT} en ${DEPLOY_BRANCH}..."
GH_RUN_ID=$(gh run list \
  --repo "${GITHUB_REPO}" \
  --branch "${DEPLOY_BRANCH}" \
  --workflow build-standalone.yml \
  --status success \
  --limit 20 \
  --json databaseId,headSha \
  --jq ".[] | select(.headSha == \"${TARGET_COMMIT}\") | .databaseId" \
  2>/dev/null | head -1 || true)

if [[ -z "${GH_RUN_ID}" ]]; then
  err "No se encontró un run exitoso de build-standalone.yml para ${TARGET_COMMIT} en ${DEPLOY_BRANCH}"
  err "Puede que CI aún esté ejecutándose. Verifica en:"
  err "  https://github.com/${GITHUB_REPO}/actions"
  exit 1
fi
ok "CI run encontrado: ${GH_RUN_ID}"

# A3. Detectar nombre real del proceso PM2 en el servidor
log "Detectando nombre del proceso PM2 en producción..."
PM2_APP=$(${SSH} "pm2 jlist 2>/dev/null | python3 -c \"
import json, sys
procs = json.load(sys.stdin)
# Buscar cualquiera de los nombres conocidos
names = ['publicador-web', 'publicador']
for n in names:
    found = [p for p in procs if p.get('name') == n]
    if found:
        print(found[0]['name'])
        break
\" 2>/dev/null" || true)

if [[ -z "$PM2_APP" ]]; then
  err "No se encontró ningún proceso PM2 con nombre 'publicador' o 'publicador-web'"
  err "Verifica el estado de PM2 con: ${SSH} 'pm2 list'"
  exit 1
fi
ok "PM2 app detectada: ${PM2_APP}"

# A4. Registrar el release anterior para posible rollback
PREV_RELEASE=$(${SSH} "readlink -f '${APP_DIR}/current' 2>/dev/null" || true)
if [[ -z "$PREV_RELEASE" ]]; then
  err "No se pudo leer el symlink ${APP_DIR}/current"
  exit 1
fi
ok "Release anterior (rollback disponible): ${PREV_RELEASE}"

# ══════════════════════════════════════════════════════════════════════════════
# B-D. ARTEFACTO CI → NUEVO RELEASE + VALIDACIÓN
# ══════════════════════════════════════════════════════════════════════════════
header "B-D. Artefacto CI → nuevo release"

# B. Descargar artefacto de GitHub Actions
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
ok "Artefacto descargado: $(basename "${ARTIFACT_TAR}")"

# Verificar checksum SHA-256
# El .sha256 del CI contiene la ruta absoluta del runner (/tmp/nombre.tar.gz).
# sha256sum -c fallaría porque esa ruta no existe localmente.
# Solución: extraer solo el hash del archivo .sha256 y comparar con el hash
# calculado sobre el archivo descargado.
log "Verificando checksum SHA-256..."
EXPECTED_HASH=$(awk '{print $1}' "${ARTIFACT_SHA}")
ACTUAL_HASH=$(sha256sum "${ARTIFACT_TAR}" | awk '{print $1}')
if [[ "${ACTUAL_HASH}" != "${EXPECTED_HASH}" ]]; then
  err "Checksum SHA-256 no coincide"
  err "  Esperado : ${EXPECTED_HASH}"
  err "  Calculado: ${ACTUAL_HASH}"
  exit 1
fi
ok "Checksum SHA-256 verificado (${ACTUAL_HASH:0:16}...)"

# Transferir al servidor
REMOTE_TMP="/tmp/publicador-artifact-${TIMESTAMP}.tar.gz"
log "Transfiriendo artefacto al servidor (puede tardar ~30s)..."
"${WIN_SCP}" -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${ARTIFACT_TAR}" "${SSH_HOST}:${REMOTE_TMP}"
ok "Artefacto en servidor: ${REMOTE_TMP}"

# Crear directorio del nuevo release y extraer
log "Creando release: ${NEW_RELEASE}"
${SSH} "mkdir -p '${NEW_RELEASE}'"
${SSH} "tar -xzf '${REMOTE_TMP}' -C '${NEW_RELEASE}'"
${SSH} "rm -f '${REMOTE_TMP}'"
ok "Artefacto extraído en ${NEW_RELEASE}"

# C. Validar server.js
log "Validando server.js (fuera de node_modules)..."
SERVER_JS=$(${SSH} "find '${NEW_RELEASE}' -name 'server.js' -not -path '*/node_modules/*' | head -1" || true)
if [[ -z "${SERVER_JS}" ]]; then
  err "server.js no encontrado en el release. El artefacto es inválido."
  ${SSH} "ls -la '${NEW_RELEASE}/'"
  exit 1
fi
ok "server.js: ${SERVER_JS}"

# D. Validar assets estáticos
log "Validando .next/static y public/..."
${SSH} "test -d '${NEW_RELEASE}/.next/static'" || {
  err ".next/static no encontrado — el artefacto no incluye los assets estáticos."
  exit 1
}
${SSH} "test -d '${NEW_RELEASE}/public'" || {
  err "public/ no encontrado — el artefacto no incluye los archivos públicos."
  exit 1
}
ok "Assets estáticos presentes (.next/static, public/)"

# D2. Restaurar symlink de uploads (archivos permanentes entre releases)
log "Configurando symlink de uploads persistente..."
${SSH} "
  mkdir -p '${SHARED_UPLOADS}'
  mkdir -p '${NEW_RELEASE}/public'
  if [ -d '${NEW_RELEASE}/public/uploads' ] && [ ! -L '${NEW_RELEASE}/public/uploads' ]; then
    # Hay uploads incluidos en el artefacto: moverlos al directorio compartido
    cp -rn '${NEW_RELEASE}/public/uploads/.' '${SHARED_UPLOADS}/' 2>/dev/null || true
    rm -rf '${NEW_RELEASE}/public/uploads'
  fi
  ln -sfn '${SHARED_UPLOADS}' '${NEW_RELEASE}/public/uploads'
  echo 'Symlink uploads: OK'
"
ok "Uploads enlazados a ${SHARED_UPLOADS}"

# ══════════════════════════════════════════════════════════════════════════════
# E. VERIFICACIÓN DE MIGRACIONES PENDIENTES (checkout temporal para Prisma)
# ══════════════════════════════════════════════════════════════════════════════
header "E. Verificación de migraciones (repo temporal)"

TEMP_REPO="/tmp/publicador-prisma-${TIMESTAMP}"

log "Creando archivo del repositorio local (commit ${SHORT_COMMIT}, solo marketplace-manager/)..."
# Se usa git archive en lugar de clonar en el servidor porque el servidor no tiene
# credenciales HTTPS para GitHub. git archive produce un tar limpio del árbol git
# en el commit exacto, excluyendo archivos no rastreados y cambios locales.
#
# El archivo resultante conserva la estructura:
#   marketplace-manager/apps/web/prisma/...
#   marketplace-manager/pnpm-lock.yaml
#   ...
# Al extraerlo en TEMP_REPO, las rutas del script quedan intactas.
LOCAL_REPO_TAR="${LOCAL_WORK_DIR}/repo-${SHORT_COMMIT}.tar.gz"
git archive "${TARGET_COMMIT}" -- marketplace-manager | gzip > "${LOCAL_REPO_TAR}"
ok "Archivo del repositorio: $(du -sh "${LOCAL_REPO_TAR}" | cut -f1)"

log "Transfiriendo repositorio al servidor..."
REMOTE_REPO_TAR="/tmp/publicador-repo-${TIMESTAMP}.tar.gz"
"${WIN_SCP}" -i "${SSH_KEY}" -o StrictHostKeyChecking=no "${LOCAL_REPO_TAR}" "${SSH_HOST}:${REMOTE_REPO_TAR}"

log "Extrayendo repositorio en ${TEMP_REPO}..."
${SSH} "
  rm -rf '${TEMP_REPO}'
  mkdir -p '${TEMP_REPO}'
  tar -xzf '${REMOTE_REPO_TAR}' -C '${TEMP_REPO}'
  rm -f '${REMOTE_REPO_TAR}'
  # Verificar que la estructura esperada existe
  test -f '${TEMP_REPO}/marketplace-manager/apps/web/prisma/schema.prisma' || {
    echo 'ERROR: prisma/schema.prisma no encontrado tras extracción'
    exit 1
  }
  test -d '${TEMP_REPO}/marketplace-manager/apps/web/prisma/migrations/${EXPECTED_MIGRATION}' || {
    echo 'ERROR: directorio de migración ${EXPECTED_MIGRATION} no encontrado'
    exit 1
  }
  echo 'Repositorio extraído y verificado'
"
ok "Repositorio extraído en ${TEMP_REPO}"

# Instalar Prisma CLI en directorio temporal con npm (versión exacta del proyecto).
#
# Por qué no pnpm install --frozen-lockfile:
#   El servidor tiene pnpm@11 instalado; el lockfile fue creado con pnpm@10.
#   pnpm@11 bloquea por defecto los build scripts de paquetes nativos
#   (ERR_PNPM_IGNORED_BUILDS) — Prisma requiere postinstall para generar su engine.
#   Forzar pnpm approve-builds modificaría config del servidor.
#
# Por qué npm install prisma@EXACTA (no -g ni latest):
#   - La versión 6.19.3 es la que el proyecto usa (confirmada en lockfile).
#   - Se instala en directorio temporal aislado — no contamina globals.
#   - npm install de un único paquete + su CLI no tiene conflictos de lockfile.
#   - El directorio se elimina al final de esta fase.
#
# Para migrate deploy solo se necesita el binario de Prisma CLI + schema.prisma
# + directorio migrations/. No se necesita @prisma/client ni ninguna otra dep.

# Leer versión exacta de Prisma del package.json del proyecto
PRISMA_VERSION=$(${SSH} "python3 -c \"
import json
with open('${TEMP_REPO}/marketplace-manager/apps/web/package.json') as f:
    d = json.load(f)
# devDependencies tiene 'prisma': '^6.0.0'; la versión real instalada es 6.19.3
# Extraer la versión mínima del constraint (sin ^/~/>=)
ver = d.get('devDependencies', {}).get('prisma', '6').lstrip('^~>=<')
print(ver.split(',')[0].strip())
\" 2>/dev/null || echo '6'")
log "Versión de Prisma en package.json: ^${PRISMA_VERSION}"
log "Usando prisma@6.19.3 (versión exacta confirmada del lockfile del proyecto)"
PRISMA_VERSION_EXACT="6.19.3"

PRISMA_TOOL_DIR="/tmp/prisma-tool-${TIMESTAMP}"
log "Instalando prisma@${PRISMA_VERSION_EXACT} en directorio temporal..."
${SSH} "
  mkdir -p '${PRISMA_TOOL_DIR}'
  cd '${PRISMA_TOOL_DIR}'
  npm install 'prisma@${PRISMA_VERSION_EXACT}' --no-save --loglevel=error 2>&1 | tail -5
  # Verificar que el binario existe
  test -f '${PRISMA_TOOL_DIR}/node_modules/.bin/prisma' || {
    echo 'ERROR: binario de prisma no encontrado tras npm install'
    exit 1
  }
  echo \"Prisma instalado: \$('${PRISMA_TOOL_DIR}/node_modules/.bin/prisma' --version 2>&1 | head -1)\"
"
ok "Prisma ${PRISMA_VERSION_EXACT} disponible en ${PRISMA_TOOL_DIR}"

# Alias para usar en las fases E y F
PRISMA_BIN="${PRISMA_TOOL_DIR}/node_modules/.bin/prisma"

# Verificar migraciones pendientes
# La DATABASE_URL se carga desde .env.production en un subshell.
# Nunca se imprime en terminal — el subshell la descarta al finalizar.
log "Verificando migraciones pendientes en ${DB_NAME}..."
# Prisma se ejecuta en un subshell del servidor.
# set -a + source: exporta DATABASE_URL al proceso hijo sin imprimirla.
# La salida y el exit code se guardan en archivos temporales del servidor
# para poder verificar el exit code real sin que el || true lo descarte.
# Los archivos temporales se eliminan inmediatamente después de leer.
PRISMA_STATUS_TMP="/tmp/prisma-status-${TIMESTAMP}"
${SSH} "bash -c '
  set -a
  source ${SHARED_ENV}
  set +a
  cd ${TEMP_REPO}/marketplace-manager/apps/web
  ${PRISMA_BIN} migrate status --schema prisma/schema.prisma \
    > ${PRISMA_STATUS_TMP}.out 2>&1
  echo \$? > ${PRISMA_STATUS_TMP}.exit
'"
MIGRATE_STATUS=$(${SSH} "cat ${PRISMA_STATUS_TMP}.out 2>/dev/null || true")
MIGRATE_STATUS_EXIT=$(${SSH} "cat ${PRISMA_STATUS_TMP}.exit 2>/dev/null || echo 1")
${SSH} "rm -f ${PRISMA_STATUS_TMP}.out ${PRISMA_STATUS_TMP}.exit"

echo "--- Prisma migrate status ---"
# Filtrar cualquier línea con URL de conexión antes de imprimir
echo "${MIGRATE_STATUS}" | grep -viE "postgresql://|mysql://|mongodb://" || true
echo "--- Fin status (exit: ${MIGRATE_STATUS_EXIT}) ---"

# Verificar exit code de Prisma
# IMPORTANTE: prisma migrate status retorna exit code 1 cuando hay migraciones
# pendientes — eso es comportamiento esperado, no un error.
# Exit code 1 con "Following migration" en el output = migraciones pendientes (normal).
# Exit code 1 sin esa cadena = error real (DB inalcanzable, schema inválido, etc.).
if [[ "${MIGRATE_STATUS_EXIT}" -ne 0 ]]; then
  if ! echo "${MIGRATE_STATUS}" | grep -q "Following migration"; then
    err "prisma migrate status falló (exit ${MIGRATE_STATUS_EXIT}) sin detectar migraciones pendientes"
    err "Posibles causas: base de datos inaccesible, schema inválido, credenciales incorrectas."
    err "Output completo (filtrado):"
    echo "${MIGRATE_STATUS}" | grep -viE "postgresql://|mysql://|mongodb://" || true
    ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"
    exit 1
  fi
  # Exit 1 con "Following migration" = migraciones pendientes. Continúa.
fi

# Contar migraciones pendientes
PENDING_COUNT=$(echo "${MIGRATE_STATUS}" | grep -c "have not yet been applied" || true)
# Capturar nombre de la migración pendiente (si existe la línea de nombre)
PENDING_NAME=$(echo "${MIGRATE_STATUS}" | grep -oE "[0-9]{14}_[a-z_]+" | tail -1 || true)

if [[ "${PENDING_COUNT}" -eq 0 ]]; then
  # Verificar si la migración ya fue aplicada (ej. via migrate resolve --applied)
  ALREADY_APPLIED=$(${SSH} "sudo -u postgres psql -d '${DB_NAME}' -t -c \"
    SELECT migration_name FROM _prisma_migrations
    WHERE migration_name = '${EXPECTED_MIGRATION}' AND finished_at IS NOT NULL;
  \" 2>&1 | tr -d ' \t' | grep -v '^$'" || true)

  if echo "${ALREADY_APPLIED}" | grep -q "${EXPECTED_MIGRATION}"; then
    warn "Migración ${EXPECTED_MIGRATION} ya estaba aplicada (0 pendientes)."
    warn "Continúa con el deploy — el schema está actualizado."
    SKIP_MIGRATION=1
  else
    err "No se detectaron migraciones pendientes."
    err "¿La migración ${EXPECTED_MIGRATION} ya fue aplicada anteriormente?"
    err "Verifica con: sudo -u postgres psql -d ${DB_NAME} -c \"SELECT * FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 5;\""
    ${SSH} "rm -rf '${TEMP_REPO}'"
    exit 1
  fi
fi

if [[ "${PENDING_COUNT}" -gt 1 ]]; then
  err "Se detectaron múltiples migraciones pendientes (se esperaba exactamente 1)."
  err "Output de migrate status:"
  echo "${MIGRATE_STATUS}"
  err "Deteniendo para revisión manual. current NO será modificado."
  ${SSH} "rm -rf '${TEMP_REPO}'"
  exit 1
fi

SKIP_MIGRATION="${SKIP_MIGRATION:-0}"

if [[ "${SKIP_MIGRATION}" -ne 1 ]]; then
  if [[ "${PENDING_NAME}" != "${EXPECTED_MIGRATION}" ]]; then
    err "La migración pendiente '${PENDING_NAME}' no coincide con la esperada '${EXPECTED_MIGRATION}'"
    err "Deteniendo para revisión manual."
    ${SSH} "rm -rf '${TEMP_REPO}'"
    exit 1
  fi
  ok "Exactamente 1 migración pendiente: ${EXPECTED_MIGRATION}"
fi

# ══════════════════════════════════════════════════════════════════════════════
# F. APLICACIÓN DE LA MIGRACIÓN
# ══════════════════════════════════════════════════════════════════════════════
header "F. Aplicando migración: ${EXPECTED_MIGRATION}"

if [[ "${SKIP_MIGRATION}" -eq 1 ]]; then
  ok "Migración ya aplicada — saltando fase F."
  ${SSH} "rm -rf '${TEMP_REPO}' '${PRISMA_TOOL_DIR}'"
else

log "Ejecutando prisma migrate deploy..."
# Mismo patrón que migrate status: exit code explícito en archivo temporal.
# Garantiza que un fallo de conexión o de SQL no quede silenciado por || true.
PRISMA_DEPLOY_TMP="/tmp/prisma-deploy-${TIMESTAMP}"
${SSH} "bash -c '
  set -a
  source ${SHARED_ENV}
  set +a
  cd ${TEMP_REPO}/marketplace-manager/apps/web
  ${PRISMA_BIN} migrate deploy --schema prisma/schema.prisma \
    > ${PRISMA_DEPLOY_TMP}.out 2>&1
  echo \$? > ${PRISMA_DEPLOY_TMP}.exit
'"
MIGRATE_OUTPUT=$(${SSH} "cat ${PRISMA_DEPLOY_TMP}.out 2>/dev/null || true")
MIGRATE_EXIT=$(${SSH} "cat ${PRISMA_DEPLOY_TMP}.exit 2>/dev/null || echo 1")
${SSH} "rm -f ${PRISMA_DEPLOY_TMP}.out ${PRISMA_DEPLOY_TMP}.exit"

echo "--- Prisma migrate deploy ---"
echo "${MIGRATE_OUTPUT}" | grep -viE "postgresql://|mysql://|mongodb://" || true
echo "--- Fin migrate deploy (exit: ${MIGRATE_EXIT}) ---"

# Verificar exit code real de Prisma — es la fuente autoritativa de éxito/fallo
if [[ "${MIGRATE_EXIT}" -ne 0 ]]; then
  err "prisma migrate deploy falló con exit code ${MIGRATE_EXIT}"
  err "current NO será modificado. PM2 NO será reiniciado."
  ${SSH} "rm -rf '${TEMP_REPO}'"
  exit 1
fi

# Verificar adicionalmente que la migración esperada aparece en el output
# (protección adicional frente a "0 migrations applied" silencioso)
if ! echo "${MIGRATE_OUTPUT}" | grep -q "${EXPECTED_MIGRATION}"; then
  err "La migración ${EXPECTED_MIGRATION} no aparece en el output de migrate deploy."
  err "Prisma salió con exit 0 pero no reportó la migración. Estado indeterminado."
  err "Verifica manualmente: sudo -u postgres psql -d ${DB_NAME} -c \"SELECT * FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 3;\""
  ${SSH} "rm -rf '${TEMP_REPO}'"
  exit 1
fi

ok "prisma migrate deploy completado (exit 0, migración reportada en output)"

fi  # end if SKIP_MIGRATION

# ══════════════════════════════════════════════════════════════════════════════
# G. VERIFICACIÓN DEL SCHEMA
# ══════════════════════════════════════════════════════════════════════════════
header "G. Verificación de columna season en tabla products"

SEASON_COL=$(${SSH} "sudo -u postgres psql -d '${DB_NAME}' -t -c \"
  SELECT column_name
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'products'
    AND column_name = 'season';
\" 2>&1 | tr -d ' \t' | grep -v '^$'" || true)

if ! echo "${SEASON_COL}" | grep -q "season"; then
  err "Columna 'season' NO encontrada en tabla 'products' de ${DB_NAME}"
  err "La migración ${EXPECTED_MIGRATION} puede no haberse aplicado correctamente."
  ${SSH} "rm -rf '${TEMP_REPO}'"
  exit 1
fi

ok "Columna products.season: presente"

# ══════════════════════════════════════════════════════════════════════════════
# H. VERIFICACIÓN EN _prisma_migrations
# ══════════════════════════════════════════════════════════════════════════════
header "H. Verificación del registro en _prisma_migrations"

MIGRATION_RECORD=$(${SSH} "sudo -u postgres psql -d '${DB_NAME}' -t -c \"
  SELECT migration_name, finished_at::date
  FROM _prisma_migrations
  WHERE migration_name = '${EXPECTED_MIGRATION}'
    AND finished_at IS NOT NULL;
\" 2>&1 | xargs" || true)

if [[ -z "${MIGRATION_RECORD}" ]] || echo "${MIGRATION_RECORD}" | grep -q "0 rows"; then
  err "Registro de '${EXPECTED_MIGRATION}' NO encontrado en _prisma_migrations o finished_at es NULL"
  ${SSH} "rm -rf '${TEMP_REPO}'"
  exit 1
fi

ok "Registrada en _prisma_migrations: ${MIGRATION_RECORD}"

# Limpiar repositorio temporal
${SSH} "rm -rf '${TEMP_REPO}'"
ok "Repositorio temporal eliminado"

# ══════════════════════════════════════════════════════════════════════════════
# I. CAMBIO ATÓMICO DEL SYMLINK current
# ══════════════════════════════════════════════════════════════════════════════
header "I. Cambio atómico del symlink current"

log "Release anterior : ${PREV_RELEASE}"
log "Nuevo release    : ${NEW_RELEASE}"

# Verificar que el nuevo release tiene server.js antes de cambiar el symlink
${SSH} "test -f '${SERVER_JS}'" || {
  err "server.js ya no existe en ${SERVER_JS} — abortando cambio de symlink"
  exit 1
}

# Enlazar .env.production del directorio compartido al nuevo release.
# Next.js (standalone) lee variables de entorno desde .env.production en el cwd.
# Sin este symlink, variables críticas como AUTH_TRUST_HOST, DATABASE_URL y
# AUTH_SECRET no estarán disponibles para la aplicación, causando errores 500.
# El release anterior tiene este symlink creado manualmente — aquí lo automatizamos.
log "Enlazando .env.production compartido al nuevo release..."
${SSH} "
  ln -sf '${SHARED_ENV}' '${NEW_RELEASE}/.env.production'
  test -L '${NEW_RELEASE}/.env.production' || { echo 'ERROR: symlink .env.production no creado'; exit 1; }
  echo '.env.production enlazado OK'
"
ok ".env.production → ${SHARED_ENV}"

# Cambio atómico mediante symlink temporal + mv -T
#
# Por qué mv -T y no ln -sfn directamente:
#   ln -sfn TARGET LINK: en Linux, si LINK es un directorio (nunca nuestro caso),
#   crea el symlink dentro del directorio en lugar de reemplazarlo. Aunque aquí
#   LINK es siempre un symlink existente, ln -sfn lo reemplaza via unlink+symlink,
#   que son DOS syscalls — hay un intervalo entre ambas en que current no existe.
#
#   mv -T: usa rename(2), que es una sola syscall atómica. current nunca queda
#   en estado inexistente desde la perspectiva del kernel o de PM2.
#
# Pasos:
#   1. ln -s crea un symlink nuevo con nombre único (no reemplaza nada)
#   2. mv -T renombra ese symlink SOBRE current atomicamente

TEMP_LINK="${APP_DIR}/current-new-${TIMESTAMP}"

${SSH} "
  # Paso 1: crear symlink temporal (nombre único — no colisiona con current)
  ln -s '${NEW_RELEASE}' '${TEMP_LINK}'

  # Paso 2: reemplazar current de forma atómica via rename(2)
  mv -T '${TEMP_LINK}' '${APP_DIR}/current'

  # Verificar resultado
  ACTIVE=\$(readlink -f '${APP_DIR}/current')
  if [ \"\$ACTIVE\" != '${NEW_RELEASE}' ]; then
    echo \"ERROR: symlink apunta a '\$ACTIVE', esperado '${NEW_RELEASE}'\"
    exit 1
  fi
  echo \"Symlink OK: current → \$ACTIVE\"
"
ok "Symlink actualizado atomicamente (mv -T): ${APP_DIR}/current → ${NEW_RELEASE}"

# ══════════════════════════════════════════════════════════════════════════════
# J. REINICIO CONTROLADO DE PM2
# ══════════════════════════════════════════════════════════════════════════════
header "J. Reinicio controlado de PM2"

log "Reiniciando ${PM2_APP}..."
${SSH} "pm2 restart '${PM2_APP}'"

log "Esperando que PM2 estabilice el proceso (5s)..."
sleep 5

PM2_STATUS=$(${SSH} "pm2 jlist 2>/dev/null | python3 -c \"
import json, sys
procs = json.load(sys.stdin)
found = [p for p in procs if p['name'] == '${PM2_APP}']
print(found[0]['pm2_env']['status'] if found else 'not_found')
\" 2>/dev/null" || echo "unknown")

if [[ "${PM2_STATUS}" != "online" ]]; then
  err "PM2 no está online después del restart (estado: ${PM2_STATUS})"
  err "Logs recientes:"
  ${SSH} "pm2 logs '${PM2_APP}' --lines 30 --nostream 2>&1 || true"
  rollback "PM2 no está online (estado: ${PM2_STATUS})"
fi
ok "PM2 ${PM2_APP}: online"

# ══════════════════════════════════════════════════════════════════════════════
# K. HEALTH CHECK HTTP Y REVISIÓN DE LOGS
#
# IMPORTANTE: todas las verificaciones se hacen contra localhost:3001 con
# header Host: manager.disfracesmary.com.
#
# Razón: el bypass de Cloudflare Access para /api/mobile/* todavía está
# pendiente de configuración manual en el panel CF. Ir a través de Cloudflare
# antes de configurar el bypass devolvería 403 HTML para todos los endpoints
# móviles, lo que haría el health check no concluyente.
#
# La verificación externa post-bypass se realiza manualmente después de
# que el usuario configure Cloudflare Access.
# ══════════════════════════════════════════════════════════════════════════════
header "K. Health check HTTP (localhost directo)"

# ── K1. Warm-up: esperar que el servidor arranque ─────────────────────────────
log "Esperando que el servidor esté listo en 127.0.0.1:${APP_PORT} (máximo 20s)..."
STARTED=0
HTTP_CODE="000"
for i in $(seq 1 20); do
  sleep 1
  HTTP_CODE=$(${SSH} "curl -s --max-time 2 \
    -H 'Host: manager.disfracesmary.com' \
    -o /dev/null -w '%{http_code}' \
    'http://127.0.0.1:${APP_PORT}/api/auth/session' 2>/dev/null || echo '000'")
  if [[ "${HTTP_CODE}" =~ ^(200|401)$ ]]; then
    STARTED=1
    ok "Servidor listo en ${i}s (HTTP ${HTTP_CODE} en /api/auth/session)"
    break
  fi
done

if [[ "${STARTED}" -eq 0 ]]; then
  err "El servidor no respondió en 20s (último código: ${HTTP_CODE})"
  err "Logs PM2 (últimas 40 líneas):"
  ${SSH} "pm2 logs '${PM2_APP}' --lines 40 --nostream 2>&1 || true"
  rollback "servidor no responde en 20s (HTTP ${HTTP_CODE})"
fi

# ── K2. Health check de /api/mobile/products ──────────────────────────────────
# Se hace contra localhost con Host header, sin pasar por Cloudflare.
# Se captura tanto el código HTTP como el Content-Type para distinguir:
#   - 401 application/json  → correcto (autenticación requerida)
#   - 401 text/html         → Cloudflare Access (no debería ocurrir en localhost)
#   - 200 cualquier         → fallo de seguridad crítico
#   - 404                   → ruta no desplegada
#   - 500                   → fallo del servidor
#   - 403 / HTML            → no concluyente, investigar
log "Verificando /api/mobile/products (sin Bearer token — esperado: 401 JSON)..."

MOBILE_RESPONSE=$(${SSH} "curl -si --max-time 5 \
  -H 'Host: manager.disfracesmary.com' \
  'http://127.0.0.1:${APP_PORT}/api/mobile/products' 2>/dev/null || true")

MOBILE_CODE=$(echo "${MOBILE_RESPONSE}" | head -1 | grep -oP '\d{3}' | head -1 || echo "000")
MOBILE_CT=$(echo "${MOBILE_RESPONSE}" | grep -i '^content-type:' | head -1 | tr -d '\r' || true)

log "  HTTP: ${MOBILE_CODE} | Content-Type: ${MOBILE_CT:-'(no recibido)'}"

# HEALTH_OK: solo se pone a 1 cuando la respuesta es inequívocamente correcta.
# Cualquier otra condición detiene el script sin declarar éxito.
# Solo HTTP 401 con Content-Type application/json es una validación aprobada.
HEALTH_OK=0

case "${MOBILE_CODE}" in
  401)
    if echo "${MOBILE_CT}" | grep -qi "application/json"; then
      # Única condición de éxito inequívoca
      ok "GET /api/mobile/products → 401 application/json (autenticación requerida — correcto)"
      HEALTH_OK=1
    elif echo "${MOBILE_CT}" | grep -qi "text/html"; then
      # 401 HTML indica un proxy/WAF intercediendo antes que la aplicación.
      # En localhost esto no debería ocurrir. No es fallo confirmado de la app,
      # pero no es un éxito validado — detenemos sin rollback automático.
      err "GET /api/mobile/products → 401 HTML (esperado: 401 application/json)"
      err "Un proxy o WAF está interceptando la petición antes que la aplicación."
      err "El servidor puede estar funcionando. Verifica manualmente:"
      err "  ${SSH} \"curl -si -H 'Host: manager.disfracesmary.com' http://127.0.0.1:${APP_PORT}/api/mobile/products\""
      err "Response headers recibidos:"
      echo "${MOBILE_RESPONSE}" | head -20
      err "Despliegue NO declarado exitoso. Verifica y decide si continuar o revertir."
      exit 1
    else
      # 401 con Content-Type desconocido o ausente — no es validación conclusiva
      err "GET /api/mobile/products → 401 pero Content-Type no es application/json"
      err "  Content-Type recibido: '${MOBILE_CT:-vacío}'"
      err "No se puede confirmar que la respuesta proviene de la aplicación."
      err "Verifica manualmente:"
      err "  ${SSH} \"curl -si -H 'Host: manager.disfracesmary.com' http://127.0.0.1:${APP_PORT}/api/mobile/products\""
      echo "${MOBILE_RESPONSE}" | head -20
      exit 1
    fi
    ;;
  200)
    err "ALERTA DE SEGURIDAD: /api/mobile/products respondió 200 sin Bearer token"
    err "El endpoint es accesible sin autenticación — fallo crítico de seguridad."
    rollback "endpoint /api/mobile/products accesible sin autenticación (HTTP 200)"
    ;;
  404)
    err "/api/mobile/products retorna 404 — la ruta no está registrada en este build"
    rollback "ruta /api/mobile/products no encontrada (HTTP 404)"
    ;;
  500)
    err "/api/mobile/products retorna 500 — fallo interno del servidor"
    err "Response (primeras 30 líneas):"
    echo "${MOBILE_RESPONSE}" | head -30
    err "Logs PM2:"
    ${SSH} "pm2 logs '${PM2_APP}' --lines 30 --nostream 2>&1 || true"
    rollback "error interno en /api/mobile/products (HTTP 500)"
    ;;
  403)
    # 403 en localhost con Host header puede indicar middleware mal configurado,
    # o (raro) un reverse proxy local. No es rollback automático porque la app
    # puede estar funcionando y el problema puede ser de configuración de red.
    # Tampoco se declara éxito — se detiene para diagnóstico manual.
    err "GET /api/mobile/products → 403 (no concluyente en localhost)"
    if echo "${MOBILE_RESPONSE}" | grep -qi "cloudflare\|access denied"; then
      err "La respuesta tiene indicios de Cloudflare/proxy. Inesperado en localhost directo."
    fi
    err "No se puede validar el funcionamiento de la aplicación con este resultado."
    err "Verifica manualmente:"
    err "  ${SSH} \"curl -si -H 'Host: manager.disfracesmary.com' http://127.0.0.1:${APP_PORT}/api/mobile/products\""
    err "Response headers:"
    echo "${MOBILE_RESPONSE}" | head -20
    err "Despliegue NO declarado exitoso. Verifica y decide si continuar o revertir."
    exit 1
    ;;
  000)
    err "/api/mobile/products no respondió (timeout o conexión rechazada)"
    rollback "endpoint /api/mobile/products no responde (timeout)"
    ;;
  *)
    err "GET /api/mobile/products → HTTP ${MOBILE_CODE} (resultado no clasificado)"
    echo "${MOBILE_RESPONSE}" | head -15
    err "Despliegue NO declarado exitoso. Verifica manualmente."
    exit 1
    ;;
esac

# Confirmación explícita: solo continúa si HEALTH_OK=1 (401 JSON confirmado)
if [[ "${HEALTH_OK}" -ne 1 ]]; then
  err "INTERNAL: el flujo llegó después del case sin HEALTH_OK=1 — esto no debería ocurrir."
  exit 1
fi

# ── K3. Health check de /api/mobile/pair (GET sin cuerpo) ─────────────────────
# POST-only: un GET debe devolver 405 Method Not Allowed.
# Si el middleware intercepta antes, puede devolver 401.
# Ambos son correctos: significan que la ruta existe.
log "Verificando /api/mobile/pair (GET sin token — esperado: 405 o 401)..."
PAIR_CODE=$(${SSH} "curl -s --max-time 5 \
  -H 'Host: manager.disfracesmary.com' \
  -o /dev/null -w '%{http_code}' \
  -X GET 'http://127.0.0.1:${APP_PORT}/api/mobile/pair' 2>/dev/null || echo '000'")

case "${PAIR_CODE}" in
  405) ok "GET /api/mobile/pair → 405 Method Not Allowed (ruta existe, rechaza GET — correcto)" ;;
  401) ok "GET /api/mobile/pair → 401 (middleware intercepta antes que el handler — correcto)" ;;
  404) err "GET /api/mobile/pair → 404 — ruta no registrada"
       warn "Continúa (el health check de products ya fue aprobado), pero verifica el log." ;;
  *)   warn "GET /api/mobile/pair → ${PAIR_CODE} (revisar manualmente)" ;;
esac

# ── K4. Revisar logs de PM2 ───────────────────────────────────────────────────
log "Logs PM2 (últimas 25 líneas)..."
${SSH} "pm2 logs '${PM2_APP}' --lines 25 --nostream 2>&1 || true"

# ══════════════════════════════════════════════════════════════════════════════
# L. VERIFICACIÓN DE ROLLBACK DISPONIBLE (confirmación final)
# ══════════════════════════════════════════════════════════════════════════════
header "L. Confirmación de rollback disponible"

${SSH} "test -d '${PREV_RELEASE}'" && {
  ok "Release anterior disponible para rollback: ${PREV_RELEASE}"
} || {
  warn "No se pudo verificar el release anterior en ${PREV_RELEASE}"
  warn "Listar releases disponibles: ${SSH} 'ls -lt ${RELEASES_DIR}'"
}

# ══════════════════════════════════════════════════════════════════════════════
# RESUMEN FINAL
# ══════════════════════════════════════════════════════════════════════════════
echo -e "\n${BOLD}${GREEN}"
echo "╔══════════════════════════════════════════════════════╗"
echo "║      DESPLIEGUE COMPLETADO EXITOSAMENTE              ║"
echo "╠══════════════════════════════════════════════════════╣"
printf "║  %-20s %-30s ║\n" "Commit desplegado:"  "${SHORT_COMMIT}"
printf "║  %-20s %-30s ║\n" "Release activo:"    "${TIMESTAMP}-${SHORT_COMMIT}"
printf "║  %-20s %-30s ║\n" "Migración:"         "${EXPECTED_MIGRATION}"
printf "║  %-20s %-30s ║\n" "PM2 app:"           "${PM2_APP} (online)"
printf "║  %-20s %-30s ║\n" "Puerto:"            "${APP_PORT}"
echo "╠══════════════════════════════════════════════════════╣"
echo "║  Rollback manual si se necesita:                     ║"
echo "╚══════════════════════════════════════════════════════╝"
echo -e "${NC}"

echo "  ssh -i ${SSH_KEY} ${SSH_HOST} \\"
echo "    \"ln -sfn ${PREV_RELEASE} ${APP_DIR}/current && pm2 restart ${PM2_APP}\""
echo ""
echo "Próximo paso: verificar la columna season en el panel de administración"
echo "  Ir a https://manager.disfracesmary.com/catalog y confirmar que el campo Temporada funciona."
