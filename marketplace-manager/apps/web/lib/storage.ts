/**
 * Abstracción de almacenamiento de imágenes.
 *
 * Drivers disponibles (selección por variable de entorno):
 *   - "local"  → filesystem local (dev + producción sin Spaces)
 *   - "spaces" → DigitalOcean Spaces (producción con CDN)
 *
 * Selección automática:
 *   - Si DO_SPACES_KEY está definida → SpacesDriver
 *   - Si STORAGE_DRIVER=local (o sin DO_SPACES_KEY) → LocalDriver
 *
 * Variables de entorno por driver:
 *
 * LocalDriver:
 *   UPLOAD_DIR       Ruta absoluta del directorio de uploads.
 *                    Default: {cwd}/public/uploads
 *                    Producción: /var/www/publicador/shared/uploads
 *   UPLOAD_BASE_URL  Prefijo de URL pública para las imágenes.
 *                    Default: /uploads  (relativo, sirve desde Next.js / Nginx)
 *                    Producción: https://manager.disfracesmary.com/uploads
 *
 * SpacesDriver:
 *   DO_SPACES_KEY      Access key de DigitalOcean Spaces
 *   DO_SPACES_SECRET   Secret key de DigitalOcean Spaces
 *   DO_SPACES_REGION   Región (ej: nyc3, sfo3, ams3)
 *   DO_SPACES_BUCKET   Nombre del bucket
 *   DO_SPACES_CDN_URL  URL base del CDN (opcional). Si no se define,
 *                      se usa https://{bucket}.{region}.digitaloceanspaces.com
 */

export interface UploadOptions {
  buffer: Buffer;
  productId: string;
  filename: string;
  mimeType: string;
  /** Posición en la galería; usada para ordenar si se sube más de una */
  order: number;
}

export interface UploadedFile {
  /** URL pública accesible desde el navegador */
  url: string;
  /** Clave interna del archivo (para eliminarlo después) */
  key: string;
  /** Nombre del driver que almacenó el archivo: "local" | "spaces" */
  provider: string;
}

export interface StorageDriver {
  upload(options: UploadOptions): Promise<UploadedFile>;
  delete(key: string): Promise<void>;
  /**
   * Lista todas las claves almacenadas (para reconciliación de auditoría).
   * Opcional: si no está implementado, el informe de reconciliación lo indicará.
   */
  list?(): Promise<string[]>;
}

// ── Factory ────────────────────────────────────────────────────────────────────

import { LocalDriver } from "./storage/local-driver";

let _driver: StorageDriver | null = null;

export function getStorageDriver(): StorageDriver {
  if (_driver) return _driver;

  const useSpaces =
    process.env.STORAGE_DRIVER === "spaces" || !!process.env.DO_SPACES_KEY;

  if (useSpaces) {
    // Lazy import: SpacesDriver (y @aws-sdk/client-s3) solo se carga
    // cuando realmente se va a usar Spaces. Con LocalDriver, el SDK de AWS
    // nunca se importa y no es necesario en el standalone.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SpacesDriver } = require("./storage/spaces-driver") as typeof import("./storage/spaces-driver");
    _driver = new SpacesDriver();
  } else {
    _driver = new LocalDriver();
  }

  return _driver;
}

/** Solo para tests: resetear el singleton entre casos. */
export function _resetStorageDriver(): void {
  _driver = null;
}

/**
 * Devuelve el driver apropiado para eliminar una imagen específica,
 * basándose en el campo `provider` guardado cuando se subió.
 *
 * Esto evita intentar eliminar una imagen local con el driver de Spaces
 * si STORAGE_DRIVER cambia después de que se subió la imagen.
 *
 * @param provider  El valor de `ProductImage.provider` (puede ser null para imágenes antiguas)
 */
export function getDriverForProvider(provider: string | null): StorageDriver {
  if (provider === "spaces") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { SpacesDriver } = require("./storage/spaces-driver") as typeof import("./storage/spaces-driver");
    return new SpacesDriver();
  }
  // "local" o null (imágenes anteriores a esta característica) → LocalDriver
  return new LocalDriver();
}
