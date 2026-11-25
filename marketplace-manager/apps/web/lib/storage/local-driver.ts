/**
 * LocalDriver — almacena imágenes en el filesystem local.
 *
 * Seguridad:
 * - Los nombres de archivo se sanitizan para eliminar caracteres peligrosos.
 * - Se verifica que la ruta resuelta esté dentro de UPLOAD_DIR (anti path traversal).
 * - El nombre final incluye timestamp y order para evitar colisiones.
 *
 * Para producción: configurar UPLOAD_DIR=/var/www/publicador/shared/uploads
 * y en Nginx:
 *   location /uploads/ {
 *     alias /var/www/publicador/shared/uploads/;
 *     add_header X-Content-Type-Options nosniff;
 *     add_header Content-Disposition inline;
 *   }
 */

import { mkdir, writeFile, unlink, readdir, stat, readFile } from "fs/promises";
import { join, resolve, sep, relative } from "path";
import type { StorageDriver, UploadOptions, UploadedFile } from "../storage";

export class LocalDriver implements StorageDriver {
  private get uploadDir(): string {
    return (
      process.env.UPLOAD_DIR ?? join(process.cwd(), "public", "uploads")
    );
  }

  private get baseUrl(): string {
    return process.env.UPLOAD_BASE_URL ?? "/uploads";
  }

  async upload(options: UploadOptions): Promise<UploadedFile> {
    const { buffer, productId, filename, order } = options;

    // Sanitizar productId: solo alfanumérico, guión y guión bajo
    const safeProductId = productId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeProductId || safeProductId !== productId) {
      throw new Error(`productId inválido para almacenamiento local: "${productId}"`);
    }

    // Sanitizar filename: eliminar secuencias peligrosas, mantener extensión
    const safeFilename = `${Date.now()}-${order}-${filename
      .replace(/\.{2,}/g, "_")
      .replace(/[^a-zA-Z0-9._-]/g, "_")}`;

    // Construir y verificar la ruta (anti path traversal)
    const baseResolved = resolve(this.uploadDir);
    const dir = resolve(join(baseResolved, safeProductId));
    const filePath = resolve(join(dir, safeFilename));

    if (!dir.startsWith(baseResolved + sep) && dir !== baseResolved) {
      throw new Error(`Path traversal detectado en productId: "${productId}"`);
    }
    if (!filePath.startsWith(dir + sep) && filePath !== dir) {
      throw new Error(`Path traversal detectado en filename: "${filename}"`);
    }

    await mkdir(dir, { recursive: true });
    await writeFile(filePath, buffer);

    const key = `${safeProductId}/${safeFilename}`;
    const url = `${this.baseUrl.replace(/\/$/, "")}/${key}`;

    return { url, key, provider: "local" };
  }

  /**
   * Lista todas las claves almacenadas bajo UPLOAD_DIR (recursivo).
   * Las claves usan barras inclinadas (/) independiente del sistema operativo.
   * Requerido para la reconciliación de auditoría.
   */
  async list(): Promise<string[]> {
    const baseResolved = resolve(this.uploadDir);

    async function walk(dir: string): Promise<string[]> {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
        throw err;
      }
      const files: string[] = [];
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...(await walk(fullPath)));
        } else {
          // Normalizar separadores a "/" para consistencia con las claves en BD
          files.push(relative(baseResolved, fullPath).replace(/\\/g, "/"));
        }
      }
      return files;
    }

    return walk(baseResolved);
  }

  /** Fecha de modificación de un archivo (para el período de seguridad en reconciliación). */
  async mtime(key: string): Promise<Date | null> {
    const baseResolved = resolve(this.uploadDir);
    const filePath = resolve(join(baseResolved, key));
    try {
      const s = await stat(filePath);
      return s.mtime;
    } catch {
      return null;
    }
  }

  /** Lee el contenido de un archivo por su clave interna. */
  async read(key: string): Promise<Buffer> {
    const baseResolved = resolve(this.uploadDir);
    const filePath = resolve(join(baseResolved, key));

    if (!filePath.startsWith(baseResolved + sep) && filePath !== baseResolved) {
      throw new Error(`Path traversal detectado en key de lectura: "${key}"`);
    }

    return readFile(filePath);
  }

  async delete(key: string): Promise<void> {
    // Verificar que la clave no intenta escapar del directorio de uploads
    const baseResolved = resolve(this.uploadDir);
    const filePath = resolve(join(baseResolved, key));

    if (!filePath.startsWith(baseResolved + sep) && filePath !== baseResolved) {
      throw new Error(`Path traversal detectado en key de eliminación: "${key}"`);
    }

    await unlink(filePath).catch((err: NodeJS.ErrnoException) => {
      // ENOENT: el archivo ya no existe — aceptable, no lanzar error
      if (err.code !== "ENOENT") throw err;
    });
  }
}
