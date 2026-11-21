import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Standalone: genera un artefacto auto-contenido en .next/standalone/
   * que solo necesita Node.js para correr (sin pnpm en producción).
   *
   * Uso en producción:
   *   node .next/standalone/server.js
   *
   * IMPORTANTE: copiar manualmente después del build:
   *   cp -r public .next/standalone/
   *   cp -r .next/static .next/standalone/.next/
   */
  output: "standalone",

  /**
   * Prisma necesita ser externo al bundle de Next.js para que
   * el query engine nativo de Linux funcione correctamente.
   */
  serverExternalPackages: ["@prisma/client", "prisma"],

  /**
   * En producción las imágenes vendrán de un CDN o de uploads locales.
   * Agregar el dominio del Droplet cuando esté configurado.
   */
  images: {
    remotePatterns: [
      { protocol: "http", hostname: "localhost" },
      { protocol: "https", hostname: "manager.disfracesmary.com" },
    ],
  },
};

export default nextConfig;
