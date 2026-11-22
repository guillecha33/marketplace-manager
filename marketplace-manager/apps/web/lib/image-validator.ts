/**
 * Validación de imágenes por contenido real (magic bytes).
 *
 * No confiar solo en el MIME declarado por el cliente: un archivo .php renombrado
 * como .jpg pasaría la validación de tipo pero podría ejecutarse si Nginx lo sirve.
 *
 * Esta implementación lee los primeros bytes del buffer para identificar el formato
 * real, independientemente del nombre o Content-Type declarado.
 *
 * Formatos soportados: JPEG, PNG, WebP, GIF
 */

export const MAX_IMAGE_SIZE = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export interface ValidationResult {
  ok: true;
  mimeType: AllowedMimeType;
}

export interface ValidationError {
  ok: false;
  error: string;
}

/**
 * Detecta el formato real de un buffer leyendo sus magic bytes.
 * Devuelve el MIME correcto o null si no es una imagen reconocida.
 */
export function detectMimeFromBuffer(buffer: Buffer): AllowedMimeType | null {
  if (buffer.length < 4) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // GIF: GIF87a (47 49 46 38 37 61) o GIF89a (47 49 46 38 39 61)
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) && buffer[5] === 0x61
  ) {
    return "image/gif";
  }

  // WebP: RIFF????WEBP (bytes 0-3 = "RIFF", bytes 8-11 = "WEBP")
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Valida un buffer de imagen: tamaño, formato y consistencia MIME.
 *
 * @param buffer     Contenido binario del archivo
 * @param declaredMime MIME declarado por el cliente (para verificar consistencia)
 * @param filename   Nombre original (solo para mensajes de error)
 */
export function validateImageBuffer(
  buffer: Buffer,
  declaredMime: string,
  filename: string
): ValidationResult | ValidationError {
  // 1. Tamaño
  if (buffer.length === 0) {
    return { ok: false, error: `"${filename}": el archivo está vacío.` };
  }
  if (buffer.length > MAX_IMAGE_SIZE) {
    const mb = (buffer.length / 1024 / 1024).toFixed(1);
    return { ok: false, error: `"${filename}": ${mb} MB supera el límite de 2 MB.` };
  }

  // 2. Magic bytes — formato real del archivo
  const detected = detectMimeFromBuffer(buffer);
  if (!detected) {
    return {
      ok: false,
      error: `"${filename}": el contenido del archivo no es una imagen válida (JPEG, PNG, WebP o GIF).`,
    };
  }

  // 3. Consistencia MIME declarado vs detectado
  //    Advertimos si difieren pero aceptamos el tipo real (detectado > declarado).
  //    Si el MIME declarado no es un tipo permitido, rechazamos.
  if (!ALLOWED_MIME_TYPES.includes(declaredMime as AllowedMimeType)) {
    return {
      ok: false,
      error: `"${filename}": tipo MIME no permitido (${declaredMime}). Solo JPEG, PNG, WebP y GIF.`,
    };
  }

  return { ok: true, mimeType: detected };
}
