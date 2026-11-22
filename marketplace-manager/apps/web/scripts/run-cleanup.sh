#!/usr/bin/env bash
# run-cleanup.sh — Wrapper del worker de limpieza de almacenamiento.
#
# Protege contra ejecuciones simultáneas del mismo host mediante flock(1).
# El lock es adicional al mecanismo de concurrencia de la BD (claimedAt),
# que ya garantiza que dos workers no procesen la misma tarea.
# flock evita el desperdicio de recursos cuando el cron lanza dos instancias
# antes de que la primera termine (ej. cron cada hora + proceso lento).
#
# Llamado por cron del sistema (ver deploy/cron.d/publicador-cleanup):
#   0 * * * *  publicador  /var/www/publicador/current/scripts/run-cleanup.sh
#
# Variables de entorno requeridas (leer del .env.production del cwd):
#   DATABASE_URL
#   UPLOAD_DIR
#   UPLOAD_BASE_URL
#
# Logs: /var/log/publicador/cleanup.log
# Rotación: añadir a /etc/logrotate.d/ si el volumen crece.

set -euo pipefail

LOCKFILE="/var/run/publicador-cleanup.lock"
CURRENT="/var/www/publicador/current"
LOGDIR="/var/log/publicador"
LOGFILE="${LOGDIR}/cleanup.log"

# ── Cargar .env.production si existe (para usar fuera de PM2) ──────────────
ENV_FILE="${CURRENT}/.env.production"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a; source "$ENV_FILE"; set +a
fi

# ── Crear directorio de logs si no existe ──────────────────────────────────
mkdir -p "$LOGDIR"

# ── Ejecutar con lock de archivo ───────────────────────────────────────────
# flock -n: no esperar si el lock ya está tomado. Salir silenciosamente si
# hay otra instancia corriendo (cron no enviará email de error).
(
  flock -n 200 || {
    echo "$(date -u '+%Y-%m-%d %H:%M:%S UTC') [run-cleanup] Ya hay una instancia corriendo. Omitiendo." \
      >> "$LOGFILE"
    exit 0
  }

  node "${CURRENT}/scripts/cleanup-worker.mjs"

) 200>"$LOCKFILE" >> "$LOGFILE" 2>&1
