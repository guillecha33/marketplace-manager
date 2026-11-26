#!/usr/bin/env bash
# health-check.sh — Verificación rápida del estado de producción del Publicador de Ventas
#
# Uso:
#   chmod +x deploy/health-check.sh
#   ./deploy/health-check.sh
#
# Retorna exit code 0 si todo está bien, 1 si hay algún fallo.

set -euo pipefail

# ─── Configuración ────────────────────────────────────────────────────────────
APP_NAME="publicador-web"
APP_URL="http://localhost:3001/api/auth/session"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-postgres}"
MIN_DISK_MB=1024    # 1 GB libre mínimo
CURL_TIMEOUT=10     # segundos

# ─── Colores ──────────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'  # No color

# ─── Contadores ───────────────────────────────────────────────────────────────
PASS=0
FAIL=0

ok()   { echo -e "  ✅  $1"; ((PASS++)); }
fail() { echo -e "  ❌  $1"; ((FAIL++)); }
warn() { echo -e "  ${YELLOW}⚠️   $1${NC}"; }

# ─── Encabezado ───────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Health Check — Publicador de Ventas"
echo "  $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# ─── 1. Proceso PM2 ───────────────────────────────────────────────────────────
echo "1. Proceso PM2 ($APP_NAME)"

if command -v pm2 &>/dev/null; then
  PM2_STATUS=$(pm2 jlist 2>/dev/null | python3 -c "
import json, sys
procs = json.load(sys.stdin)
found = [p for p in procs if p.get('name') == '$APP_NAME']
if not found:
    print('not_found')
else:
    print(found[0].get('pm2_env', {}).get('status', 'unknown'))
" 2>/dev/null || echo "error")

  case "$PM2_STATUS" in
    online)
      ok "PM2: $APP_NAME está ONLINE"
      ;;
    not_found)
      fail "PM2: proceso '$APP_NAME' no encontrado"
      ;;
    stopped|errored)
      fail "PM2: $APP_NAME en estado '$PM2_STATUS'"
      ;;
    *)
      warn "PM2: estado '$PM2_STATUS' (esperado: online)"
      ((FAIL++))
      ;;
  esac
else
  warn "pm2 no está instalado — verificación omitida"
fi
echo ""

# ─── 2. HTTP — /api/auth/session ─────────────────────────────────────────────
echo "2. HTTP endpoint ($APP_URL)"

if command -v curl &>/dev/null; then
  HTTP_CODE=$(curl \
    --silent \
    --output /dev/null \
    --write-out "%{http_code}" \
    --max-time "$CURL_TIMEOUT" \
    "$APP_URL" 2>/dev/null || echo "000")

  if [[ "$HTTP_CODE" =~ ^(200|401)$ ]]; then
    # 401 es aceptable: significa que el endpoint responde pero no hay sesión (esperado en health check)
    ok "HTTP: respuesta $HTTP_CODE de $APP_URL"
  elif [[ "$HTTP_CODE" == "000" ]]; then
    fail "HTTP: sin respuesta (timeout o conexión rechazada)"
  else
    fail "HTTP: código inesperado $HTTP_CODE de $APP_URL"
  fi
else
  warn "curl no está instalado — verificación HTTP omitida"
fi
echo ""

# ─── 3. PostgreSQL ────────────────────────────────────────────────────────────
echo "3. PostgreSQL ($DB_HOST:$DB_PORT)"

if command -v pg_isready &>/dev/null; then
  if pg_isready \
      --host="$DB_HOST" \
      --port="$DB_PORT" \
      --username="$DB_USER" \
      --quiet 2>/dev/null; then
    ok "PostgreSQL: acepta conexiones en $DB_HOST:$DB_PORT"
  else
    fail "PostgreSQL: no acepta conexiones en $DB_HOST:$DB_PORT"
  fi
else
  warn "pg_isready no está instalado — verificación de PostgreSQL omitida"
fi
echo ""

# ─── 4. Espacio en disco ──────────────────────────────────────────────────────
echo "4. Espacio en disco"

DISK_AVAILABLE_MB=$(df -m / | awk 'NR==2 {print $4}')

if [[ -n "$DISK_AVAILABLE_MB" ]] && [[ "$DISK_AVAILABLE_MB" =~ ^[0-9]+$ ]]; then
  if (( DISK_AVAILABLE_MB >= MIN_DISK_MB )); then
    ok "Disco: ${DISK_AVAILABLE_MB} MB libres (mínimo: ${MIN_DISK_MB} MB)"
  else
    fail "Disco: solo ${DISK_AVAILABLE_MB} MB libres — se requieren al menos ${MIN_DISK_MB} MB"
  fi
else
  warn "No se pudo leer el espacio disponible en disco"
fi
echo ""

# ─── Resumen ──────────────────────────────────────────────────────────────────
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Resumen"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo -e "  ✅  Verificaciones exitosas: ${GREEN}${PASS}${NC}"

if (( FAIL > 0 )); then
  echo -e "  ❌  Verificaciones fallidas: ${RED}${FAIL}${NC}"
  echo ""
  echo -e "  ${RED}Estado: DEGRADADO${NC}"
  echo ""
  exit 1
else
  echo ""
  echo -e "  ${GREEN}Estado: OK${NC}"
  echo ""
  exit 0
fi
