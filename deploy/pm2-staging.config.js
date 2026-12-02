/**
 * PM2 — Configuración de STAGING para el Publicador de Ventas (Next.js)
 *
 * ⚠️  ENTORNO DE STAGING — no afecta producción.
 *
 * Diferencias respecto a pm2.config.js (producción):
 *   - name:   "publicador-staging"  (producción usa "publicador")
 *   - cwd:    /var/www/publicador-staging/current
 *   - PORT:   3002  (producción usa 3001)
 *   - DB:     publicador_staging  (producción usa publicador_prod)
 *   - NEXTAUTH_URL: https://staging.manager.disfracesmary.com
 *   - max_memory_restart: 300M  (más conservador — coexiste con producción)
 *   - Logs en /var/log/pm2/publicador-staging-*.log
 *
 * INICIO:
 *   pm2 start /var/www/publicador-staging/deploy/pm2-staging.config.js
 *   pm2 save
 *
 * NO usar pm2 startup — el proceso de producción ya tiene el startup configurado.
 * El staging se inicia manualmente y no sobrevive reboots (intencional).
 *
 * SECRETOS: las variables sensibles (DATABASE_URL, AUTH_SECRET, etc.)
 * se definen en /var/www/publicador-staging/shared/.env.staging (chmod 600),
 * NOT aquí. Los placeholders de este archivo son solo documentación.
 * deploy-staging.sh crea el symlink .env.staging → .env en el release.
 */

module.exports = {
  apps: [
    {
      // ── Identificación ──────────────────────────────────────────────────────
      name: "publicador-staging",

      script: "server.js",
      cwd: "/var/www/publicador-staging/current",

      // Fork: 1 proceso. Staging no justifica más.
      exec_mode: "fork",
      instances: 1,

      // ── Memoria ─────────────────────────────────────────────────────────────
      // 300M para dejar margen a producción (~127MB en uso), PostgreSQL y DM.
      // Staging debe usarse solo para pruebas funcionales, no de carga.
      max_memory_restart: "300M",

      // ── Logs ────────────────────────────────────────────────────────────────
      out_file:   "/var/log/pm2/publicador-staging-out.log",
      error_file: "/var/log/pm2/publicador-staging-error.log",
      merge_logs: false,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",

      // ── Comportamiento ante fallos ───────────────────────────────────────────
      autorestart:    true,
      max_restarts:   5,
      min_uptime:     10000,
      restart_delay:  3000,
      watch:          false,

      // ── Variables de entorno ─────────────────────────────────────────────────
      // Los valores reales se leen desde .env.staging (symlink creado por deploy-staging.sh).
      // Los placeholders de abajo documentan qué variables son necesarias.
      // No reemplazar aquí — definir en .env.staging en el servidor.
      env: {
        NODE_ENV: "staging",
        PORT: "3002",
        HOSTNAME: "127.0.0.1",

        // DATABASE_URL   → postgresql://publicador_staging:PASSWORD@localhost:5432/publicador_staging
        // AUTH_SECRET    → distinto al de producción (openssl rand -hex 32)
        // NEXTAUTH_URL   → https://staging.manager.disfracesmary.com
        AUTH_TRUST_HOST: "true",

        // DISFRACES_MARY_SYNC_KEY → distinto al de producción
        // DISFRACES_MARY_API_URL  → https://disfracesmary.com/api  (misma fuente, solo lectura)

        UPLOAD_DIR:      "/var/www/publicador-staging/shared/uploads",
        UPLOAD_BASE_URL: "https://staging.manager.disfracesmary.com/uploads",

        NEXT_TELEMETRY_DISABLED: "1",

        // ANTHROPIC_API_KEY: "" (vacío = fallback local — recomendado en staging)
      },
    },
  ],
};
