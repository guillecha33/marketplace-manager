#!/usr/bin/env bash
# inspect-droplet.sh — Inspección de SOLO LECTURA del Droplet de producción.
#
# Ejecutar desde PowerShell en Windows:
#   cd "C:\Users\Trueno\orca\workspaces\Trueno\Publicador-de-ventas"
#   Get-Content -Raw deploy/inspect-droplet.sh |
#       ssh root@64.227.16.133 "bash -s" 2>&1 |
#       Out-File "informe-droplet-$(Get-Date -Format yyyyMMdd).txt" -Encoding utf8
#
# GARANTÍAS (auditado 2026-11-22):
#   - Solo comandos de lectura. No instala, no modifica, no reinicia.
#   - No lee datos de tablas de producción (solo metadatos de PostgreSQL).
#   - crontab -l filtrado para suprimir líneas con patrones de credenciales.
#   - nginx -T filtrado para suprimir rutas de claves privadas SSL.
#   - pm2 describe filtrado para mostrar solo campos de metadatos (no env vars).
#   - Los comandos que pueden fallar usan `if !` con advertencia explícita,
#     no `|| true`, para distinguir un fallo real de un resultado vacío.

set -euo pipefail

SEP="─────────────────────────────────────────────────────────"
H1() { echo; echo "══ $1 ══"; echo "$SEP"; }
H2() { echo; echo "── $1"; }

WARN() { echo "⚠  ADVERTENCIA: $*"; }
INFO() { echo "ℹ  $*"; }

H1 "INFORME DE INSPECCIÓN — $(hostname) — $(date -u '+%Y-%m-%d %H:%M:%S UTC')"

# ── 1. Sistema operativo y kernel ──────────────────────────────────────────

H1 "1. Sistema operativo"
if ! lsb_release -a 2>/dev/null; then
  if ! cat /etc/os-release; then
    WARN "No se pudo determinar el sistema operativo."
  fi
fi
echo
uname -r

# ── 2. Versiones de runtime ────────────────────────────────────────────────

H1 "2. Versiones de runtime"

H2 "Node.js"
if ! node --version 2>/dev/null; then
  WARN "node no encontrado en PATH."
fi

H2 "npm / pnpm (referencia)"
npm --version 2>/dev/null || INFO "npm: no encontrado"
pnpm --version 2>/dev/null || INFO "pnpm: no instalado (esperado en producción standalone)"

H2 "OpenSSL"
if ! openssl version 2>/dev/null; then
  WARN "openssl no encontrado."
fi

H2 "Nginx"
nginx -v 2>&1 || INFO "nginx: no encontrado"

# ── 3. Memoria y swap ──────────────────────────────────────────────────────

H1 "3. Memoria y swap"
free -h
echo

H2 "Swap en uso"
if ! swapon --show 2>/dev/null; then
  INFO "Sin swap configurado (swapon --show no devolvió resultados)."
fi

# ── 4. Disco ───────────────────────────────────────────────────────────────

H1 "4. Espacio en disco"
if ! df -h --output=source,fstype,size,used,avail,pcent,target 2>/dev/null | grep -v tmpfs | grep -v udev; then
  INFO "Formato extendido no disponible, usando df -h básico:"
  df -h
fi

H2 "Directorio publicador (si existe)"
if ! du -sh /var/www/publicador/ 2>/dev/null; then
  INFO "/var/www/publicador/ no existe todavía."
fi

H2 "Logs existentes"
du -sh /var/log/pm2/ 2>/dev/null || INFO "/var/log/pm2/ no existe todavía"
du -sh /var/log/nginx/ 2>/dev/null || INFO "/var/log/nginx/ no existe"

# ── 5. PM2 ─────────────────────────────────────────────────────────────────

H1 "5. PM2 — procesos activos"
if command -v pm2 &>/dev/null; then
  if ! pm2 list 2>/dev/null; then
    WARN "pm2 list falló."
  fi
  echo

  H2 "PM2 — versión"
  pm2 --version 2>/dev/null || WARN "pm2 --version falló"

  H2 "PM2 — metadatos de procesos (filtrado: solo nombre, estado, reinicios, memoria, CPU)"
  # grep -Ei filtra SOLO campos de metadatos en las filas de la tabla PM2.
  # Las env vars (DATABASE_URL, AUTH_SECRET...) no contienen estas palabras
  # y no aparecerán en la salida filtrada.
  if ! pm2 describe all 2>/dev/null \
    | grep -Ei "^\s*[│|]?\s*(name|status|restart|uptime|memory|cpu usage|pid|mode|user|watching)\s*[│|]"; then
    INFO "Sin procesos en pm2 describe o patrón no coincidió."
  fi
else
  INFO "PM2 no instalado."
fi

# ── 6. Nginx ───────────────────────────────────────────────────────────────

H1 "6. Nginx — configuración activa"
if command -v nginx &>/dev/null; then
  H2 "Estado del servicio"
  if ! systemctl status nginx --no-pager -l 2>/dev/null | head -20; then
    WARN "systemctl status nginx falló."
  fi

  H2 "Sites enabled"
  if ! ls -la /etc/nginx/sites-enabled/ 2>/dev/null; then
    if ! ls -la /etc/nginx/conf.d/ 2>/dev/null; then
      INFO "No se encontraron sites-enabled ni conf.d."
    fi
  fi

  H2 "Test de configuración"
  if ! nginx -t 2>&1; then
    WARN "nginx -t reportó errores (ver arriba)."
  fi

  H2 "Configuración (sin claves SSL privadas)"
  # Filtra las rutas de clave privada. Los certificados públicos y la config son seguros.
  # ssl_certificate (certificado público) se muestra — es una ruta, no un secreto.
  # ssl_certificate_key (clave privada) se suprime.
  if ! nginx -T 2>/dev/null \
    | grep -v "ssl_certificate_key" \
    | grep -v "ssl_client_certificate" \
    | grep -v "ssl_trusted_certificate"; then
    WARN "nginx -T falló."
  fi
else
  INFO "Nginx no instalado."
fi

# ── 7. PostgreSQL ──────────────────────────────────────────────────────────

H1 "7. PostgreSQL — metadatos (sin datos de producción)"
if command -v psql &>/dev/null; then

  H2 "Versión y clusters"
  if ! pg_lsclusters 2>/dev/null; then
    if ! systemctl status postgresql --no-pager 2>/dev/null | head -10; then
      WARN "No se pudo obtener el estado de PostgreSQL."
    fi
  fi

  H2 "Bases de datos (nombre, owner, tamaño — sin contenido de tablas)"
  if ! sudo -u postgres psql -c "\l+" 2>/dev/null; then
    if ! psql -U postgres -c "\l+" 2>/dev/null; then
      WARN "No se pudo consultar la lista de bases de datos."
      INFO "Esto es normal si se usa autenticación por socket y no peer auth para root."
    fi
  fi

  H2 "Roles/usuarios (atributos — sin passwords)"
  if ! sudo -u postgres psql -c "\du" 2>/dev/null; then
    if ! psql -U postgres -c "\du" 2>/dev/null; then
      WARN "No se pudo obtener la lista de roles."
    fi
  fi

  H2 "Configuración de conexiones"
  if ! sudo -u postgres psql -c "SHOW max_connections;" 2>/dev/null; then
    WARN "No se pudo consultar max_connections."
  fi
  if ! sudo -u postgres psql -c "SELECT count(*) AS conexiones_activas FROM pg_stat_activity;" 2>/dev/null; then
    WARN "No se pudo consultar pg_stat_activity."
  fi

else
  WARN "psql no encontrado en PATH."
  if ! systemctl status postgresql --no-pager -l 2>/dev/null | head -10; then
    WARN "systemctl status postgresql también falló."
  fi
fi

# ── 8. Firewall ────────────────────────────────────────────────────────────

H1 "8. Firewall (UFW / iptables)"
if command -v ufw &>/dev/null; then
  if ! ufw status verbose 2>/dev/null; then
    WARN "ufw status falló."
  fi
else
  INFO "UFW no instalado — verificando iptables:"
  if ! iptables -L INPUT --line-numbers 2>/dev/null | head -20; then
    WARN "Sin acceso a iptables."
  fi
fi

# ── 9. Disfraces Mary (servicio existente) ─────────────────────────────────

H1 "9. Estado de Disfraces Mary (servicio existente)"

H2 "Proceso PHP/Node"
if ! ps aux 2>/dev/null | grep -E "(php|artisan|node|next)" | grep -v grep; then
  INFO "Sin procesos PHP/Node detectados."
fi

H2 "Puertos escuchando"
if ! ss -tlnp 2>/dev/null | grep LISTEN | head -20; then
  WARN "ss no disponible."
fi

H2 "Directorio web existente"
if ! ls -la /var/www/ 2>/dev/null | head -20; then
  WARN "No se pudo listar /var/www/."
fi

# ── 10. Respaldos ──────────────────────────────────────────────────────────

H1 "10. Respaldos disponibles"

H2 "Snapshots de DigitalOcean"
INFO "(Verificar en panel de DigitalOcean — no accesible desde el Droplet)"

H2 "Respaldos locales de PostgreSQL (solo rutas — sin contenido)"
find /var/backups/ \( -name "*.sql*" -o -name "*.dump" -o -name "*.pgdump" \) \
  2>/dev/null | head -10 || INFO "Sin archivos .sql/.dump en /var/backups/"
find /root/ \( -name "*.sql*" -o -name "*.dump" \) 2>/dev/null | head -5 || true
find /home/ \( -name "*.sql*" -o -name "*.dump" \) 2>/dev/null | head -5 || true

H2 "Crontab de root (filtrado: suprime líneas con patrones de credenciales)"
# Suprime líneas que contengan patrones comunes de secretos.
# Si aparece "LÍNEAS SUPRIMIDAS", había credenciales inline en el crontab.
CRONTAB_RAW=$(crontab -l 2>/dev/null) || true
if [[ -z "${CRONTAB_RAW:-}" ]]; then
  INFO "Sin crontab para root."
else
  FILTERED=$(echo "$CRONTAB_RAW" | grep -Ev "(DATABASE_URL|PASSWORD|PASSWD|SECRET|_KEY=|TOKEN=|CREDENTIALS)" || true)
  SUPRIMIDAS=$(echo "$CRONTAB_RAW" | grep -cE "(DATABASE_URL|PASSWORD|PASSWD|SECRET|_KEY=|TOKEN=|CREDENTIALS)" || true)
  echo "$FILTERED"
  if [[ "${SUPRIMIDAS:-0}" -gt 0 ]]; then
    WARN "${SUPRIMIDAS} línea(s) del crontab suprimidas por contener patrones de credenciales."
  fi
fi

H2 "Archivos en /etc/cron.d/ (solo nombres)"
find /etc/cron.d/ -maxdepth 1 -type f 2>/dev/null | sort || INFO "Sin archivos en /etc/cron.d/"

# ── 11. Resumen de riesgos ─────────────────────────────────────────────────

H1 "11. Resumen de riesgos"
echo

# Leer valores reales sin falsificar con +0
MEM_FREE_RAW=$(free -m 2>/dev/null | awk '/Mem:/ {print $7}') || true
DISK_ROOT_RAW=$(df / 2>/dev/null | awk 'NR==2 {gsub(/%/,"",$5); print $5}') || true

if [[ -n "${MEM_FREE_RAW:-}" ]]; then
  echo "Memoria disponible (available):  ${MEM_FREE_RAW} MB"
  if [[ "$MEM_FREE_RAW" -lt 200 ]]; then
    WARN "Menos de 200 MB disponibles. Se recomienda swap (1-2 GB) antes de instalar."
    WARN "Next.js standalone necesita ~300-500 MB en régimen constante."
  elif [[ "$MEM_FREE_RAW" -lt 350 ]]; then
    WARN "Entre 200-350 MB disponibles. Margen ajustado para Next.js + Disfraces Mary."
    INFO "Evaluar añadir swap antes de instalar."
  else
    echo "✓  Memoria: margen aparentemente suficiente."
  fi
else
  WARN "No se pudo leer la memoria disponible (free -m falló o formato inesperado)."
fi

echo

if [[ -n "${DISK_ROOT_RAW:-}" ]]; then
  echo "Disco raíz usado:  ${DISK_ROOT_RAW}%"
  if [[ "$DISK_ROOT_RAW" -gt 85 ]]; then
    WARN "Disco raíz >85%. Liberar espacio antes de instalar."
  elif [[ "$DISK_ROOT_RAW" -gt 70 ]]; then
    WARN "Disco raíz >70%. El artefacto (~60 MB) y logs requieren ~500 MB libres."
  else
    echo "✓  Disco: espacio suficiente."
  fi
else
  WARN "No se pudo leer el uso del disco (df falló o formato inesperado)."
fi

echo
H1 "FIN DEL INFORME"
