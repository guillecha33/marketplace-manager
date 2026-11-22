/**
 * PM2 — Configuración de producción para el Publicador de Ventas (Next.js)
 *
 * IMPORTANTE: NO compilar en el Droplet de producción.
 * El artefacto se genera en GitHub Actions y se descarga ya compilado.
 * Ver: docs/deploy-standalone.md para el flujo completo.
 *
 * RUTA DE server.js:
 * La ubicación depende de si Next.js detecta el monorepo correctamente.
 * Verificar tras el primer build con:
 *   find /var/www/publicador/current -name "server.js"
 *
 * Opciones conocidas:
 *   opción A (plana):   current/server.js
 *   opción B (monorepo): current/apps/web/server.js
 *
 * El workflow de GitHub Actions (build-standalone.yml) detecta y registra
 * la ubicación real. Ajustar `script` y `cwd` abajo si difiere.
 *
 * Almacenamiento de imágenes (OBLIGATORIO antes del primer deploy):
 *   Las fotos de productos se guardan en current/public/uploads/.
 *   Para que persistan entre despliegues, crear un directorio permanente y symlinkear:
 *
 *     mkdir -p /var/www/publicador/uploads
 *     # Después de cada extracción del artefacto:
 *     ln -sfn /var/www/publicador/uploads /var/www/publicador/current/public/uploads
 *
 * Uso:
 *   pm2 start /var/www/publicador/deploy/pm2.config.js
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

      // server.js generado por `next build` con output: "standalone".
      // No necesita pnpm ni next CLI — incluye todas sus dependencias.
      //
      // RUTA CONFIRMADA por GitHub Actions build (commit c023b87):
      //   .next/standalone/apps/web/server.js  ← monorepo pnpm
      // El tar empaqueta el contenido del standalone root, así que al extraer
      // server.js queda directamente en el cwd (no en un subdirectorio).
      script: "server.js",

      // cwd apunta al directorio donde está server.js (raíz del standalone).
      // Con releases versionados, este symlink apunta al release activo:
      //   /var/www/publicador/current → /var/www/publicador/releases/FECHA
      cwd: "/var/www/publicador/current",

      // ── Modo fork (1 proceso, no cluster) ──────────────────────────────────
      // Se elige fork porque el servidor tiene ~1 GB de RAM disponible.
      // Cluster no aporta beneficio real con 1 vCPU y solo duplica el uso de RAM.
      exec_mode: "fork",
      instances: 1,

      // ── Reinicio automático por memoria ────────────────────────────────────
      // LIMITACIÓN: max_memory_restart mide memoria RSS vía /proc y no previene
      // OOM kill del kernel. Si el proceso crece bruscamente más allá del límite
      // antes de que PM2 lo detecte, el kernel lo matará de todas formas.
      // Para prevención real de OOM: configurar cgroups o añadir swap en el Droplet.
      // 700 MB deja ~300 MB de margen para el SO y otros procesos en un Droplet de 1 GB.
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
        // Standalone escucha solo en loopback; Nginx hace el proxy externo.
        // Evita exponer el puerto directamente a internet.
        HOSTNAME: "127.0.0.1",

        // Base de datos PostgreSQL
        DATABASE_URL: "postgresql://USUARIO:PASSWORD@localhost:5432/publicador_db",

        // NextAuth
        NEXTAUTH_URL: "https://manager.disfracesmary.com",
        AUTH_SECRET: "REEMPLAZAR_CON_SECRETO_ALEATORIO_32_CHARS",
        // Requerido en producción para que NextAuth v5 acepte el host
        AUTH_TRUST_HOST: "true",

        // Sincronización interna DM ↔ Publicador
        DISFRACES_MARY_SYNC_KEY: "REEMPLAZAR_CON_CLAVE_SEGURA",
        DISFRACES_MARY_API_URL: "https://disfracesmary.com/api",

        // IA — opcional (si está vacío se usa el fallback local)
        ANTHROPIC_API_KEY: "",

        // Almacenamiento de fotografías de productos (LocalDriver por defecto)
        // UPLOAD_DIR: directorio permanente fuera de los releases.
        // Si se activa DO_SPACES_KEY, el driver cambia automáticamente a Spaces.
        UPLOAD_DIR: "/var/www/publicador/shared/uploads",
        UPLOAD_BASE_URL: "https://manager.disfracesmary.com/uploads",
        // DO_SPACES_KEY:    "",   // activar cuando se configure Spaces
        // DO_SPACES_SECRET: "",
        // DO_SPACES_REGION: "nyc3",
        // DO_SPACES_BUCKET: "",
        // DO_SPACES_CDN_URL: "",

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

    // ── Worker de limpieza de almacenamiento ───────────────────────────────────
    //
    // MÉTODO PREFERIDO: cron del sistema (ver deploy/cron.d/publicador-cleanup).
    //
    // El cron del sistema usa un usuario de servicio dedicado ('publicador'),
    // no depende de PM2, y el wrapper run-cleanup.sh usa flock para evitar
    // ejecuciones simultáneas a nivel de SO.
    //
    // Esta entrada de PM2 se mantiene como ALTERNATIVA si no se puede configurar
    // cron del sistema. Para activarla:
    //   1. Verificar que PM2 >= 5.x está instalado
    //   2. Descomentar el bloque de abajo
    //   3. pm2 start /var/www/publicador/deploy/pm2.config.js --only publicador-cleanup
    //   4. pm2 save
    //
    // NO activar ambos métodos (cron del sistema + PM2) simultáneamente.
    //
    // {
    //   name: "publicador-cleanup",
    //   script: "scripts/cleanup-worker.mjs",
    //   cwd: "/var/www/publicador/current",
    //   exec_mode: "fork",
    //   instances: 1,
    //   autorestart: false,
    //   cron_restart: "0 * * * *",
    //   out_file: "/var/log/pm2/publicador-cleanup-out.log",
    //   error_file: "/var/log/pm2/publicador-cleanup-error.log",
    //   merge_logs: false,
    //   log_date_format: "YYYY-MM-DD HH:mm:ss Z",
    //   env: { NODE_ENV: "production" },
    // },
  ],
};
