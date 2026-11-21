/**
 * PM2 — Configuración de producción para el Publicador de Ventas (Next.js)
 *
 * Uso:
 *   pm2 start deploy/pm2.config.js
 *   pm2 save
 *   pm2 startup
 *
 * Logs:
 *   pm2 logs publicador-web
 *   tail -f /var/log/pm2/publicador-out.log
 */

module.exports = {
  apps: [
    {
      // ── Identificación ──────────────────────────────────────────────────────
      name: "publicador-web",
      script: "node_modules/.bin/next",
      args: "start",

      // Directorio raíz de la app Next.js (ajustar si se cambia la estructura)
      cwd: "/var/www/publicador/marketplace-manager/apps/web",

      // ── Modo fork (1 proceso, no cluster) ──────────────────────────────────
      // Se elige fork porque el servidor tiene ~1 GB de RAM disponible.
      // Cluster no aporta beneficio real con 1 vCPU y solo duplica el uso de RAM.
      exec_mode: "fork",
      instances: 1,

      // ── Reinicio automático por memoria ────────────────────────────────────
      // Next.js con caché de ISR puede crecer; 700 MB deja margen antes del límite de 1 GB.
      max_memory_restart: "700M",

      // ── Logs ───────────────────────────────────────────────────────────────
      out_file: "/var/log/pm2/publicador-out.log",
      error_file: "/var/log/pm2/publicador-error.log",
      merge_logs: false,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",

      // ── Comportamiento ante fallos ──────────────────────────────────────────
      autorestart: true,
      max_restarts: 5,
      min_uptime: 10000,          // 10 segundos mínimo de vida para contar como "inicio exitoso"
      restart_delay: 3000,        // Espera 3s entre reinicios para evitar crash loop inmediato
      watch: false,               // No usar watch en producción (muy costoso en CPU)

      // ── Variables de entorno de producción ─────────────────────────────────
      // IMPORTANTE: reemplazar los placeholders antes del despliegue.
      // Preferir usar un archivo .env.production en el cwd en lugar de hardcodear aquí.
      env: {
        NODE_ENV: "production",
        PORT: "3001",

        // Base de datos PostgreSQL
        DATABASE_URL: "postgresql://USUARIO:PASSWORD@localhost:5432/publicador_db",

        // NextAuth
        NEXTAUTH_URL: "https://manager.disfracesmary.com",
        NEXTAUTH_SECRET: "REEMPLAZAR_CON_SECRETO_ALEATORIO_32_CHARS",

        // Sincronización interna DM ↔ Publicador
        DISFRACES_MARY_SYNC_KEY: "REEMPLAZAR_CON_CLAVE_SEGURA",
        DISFRACES_MARY_API_URL: "https://disfracesmary.com/api",

        // IA — opcional (si está vacío se usa el fallback local)
        ANTHROPIC_API_KEY: "",

        // Next.js — desactivar telemetría
        NEXT_TELEMETRY_DISABLED: "1",
      },

      // Variables de entorno adicionales solo para modo desarrollo (pm2 start --env development)
      env_development: {
        NODE_ENV: "development",
        PORT: "3001",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
};
