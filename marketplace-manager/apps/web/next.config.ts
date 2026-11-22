import type { NextConfig } from "next";
import path from "path";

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
   * outputFileTracingRoot: raíz del monorepo pnpm.
   *
   * CRÍTICO para pnpm workspaces: sin esto, el standalone output crea
   * symlinks en node_modules/ que apuntan a la store de pnpm
   * (../../../node_modules/.pnpm/) que NO existe en el artefacto.
   * Resultado: servidor arranca pero falla con módulos no encontrados.
   *
   * Con esta opción, Next.js traza los archivos desde la raíz del monorepo
   * e incluye los archivos reales de .pnpm en el standalone output.
   *
   * Ref: https://nextjs.org/docs/pages/api-reference/config/next-config-js/output#monorepos
   */
  outputFileTracingRoot: path.join(__dirname, "../../"),

  /**
   * Prisma necesita ser externo al bundle de Next.js para que
   * el query engine nativo de Linux funcione correctamente.
   */
  serverExternalPackages: ["@prisma/client", "prisma"],

  /**
   * outputFileTracingIncludes: incluir paquetes que pnpm virtualiza en su
   * virtual store (.pnpm/) y que Next.js standalone no captura con outputFileTracing.
   *
   * Problema: en monorepos pnpm, next/dist/*.js usa require('@swc/helpers/...')
   * y require('styled-jsx/...') con paths relativos que asumen que estos paquetes
   * están en node_modules/ — pero pnpm los coloca en node_modules/.pnpm/ con
   * symlinks. El standalone output incluye los symlinks pero no el contenido real.
   *
   * Solución: incluir explícitamente estos paquetes para que outputFileTracing
   * los copie como archivos reales (no symlinks) al standalone output.
   */
  outputFileTracingIncludes: {
    "/**": [
      "./node_modules/@swc/helpers/**",
      "./node_modules/styled-jsx/**",
    ],
  },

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
