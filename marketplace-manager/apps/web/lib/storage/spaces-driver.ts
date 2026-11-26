/**
 * SpacesDriver — almacena imágenes en DigitalOcean Spaces (compatible S3).
 *
 * Variables de entorno requeridas:
 *   DO_SPACES_KEY      Access key
 *   DO_SPACES_SECRET   Secret key
 *   DO_SPACES_REGION   Región (ej: nyc3)
 *   DO_SPACES_BUCKET   Nombre del bucket
 *   DO_SPACES_CDN_URL  URL base del CDN (opcional, mejora latencia)
 *                      Ej: https://mi-bucket.nyc3.cdn.digitaloceanspaces.com
 *
 * Las imágenes se suben como public-read.
 * La clave en Spaces es: products/{productId}/{timestamp}-{order}-{filename}
 * La URL pública es: {CDN_URL o endpoint}/{key}
 */

import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import type { StorageDriver, UploadOptions, UploadedFile } from "../storage";

function requiredEnv(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error(`Variable de entorno requerida para Spaces: ${name}`);
  return val;
}

export class SpacesDriver implements StorageDriver {
  private _client: S3Client | null = null;
  private _bucket: string | null = null;
  private _baseUrl: string | null = null;

  /** Inicializa el cliente S3 de forma lazy (al primer uso). */
  private init(): { client: S3Client; bucket: string; baseUrl: string } {
    if (this._client && this._bucket && this._baseUrl) {
      return { client: this._client, bucket: this._bucket, baseUrl: this._baseUrl };
    }

    const region = requiredEnv("DO_SPACES_REGION");
    const bucket = requiredEnv("DO_SPACES_BUCKET");
    const key = requiredEnv("DO_SPACES_KEY");
    const secret = requiredEnv("DO_SPACES_SECRET");

    const spacesEndpoint = `https://${region}.digitaloceanspaces.com`;
    const baseUrl =
      process.env.DO_SPACES_CDN_URL?.replace(/\/$/, "") ??
      `${spacesEndpoint}/${bucket}`;

    const client = new S3Client({
      region,
      endpoint: spacesEndpoint,
      credentials: { accessKeyId: key, secretAccessKey: secret },
      forcePathStyle: false,
    });

    this._client = client;
    this._bucket = bucket;
    this._baseUrl = baseUrl;

    return { client, bucket, baseUrl };
  }

  async upload(options: UploadOptions): Promise<UploadedFile> {
    const { client, bucket, baseUrl } = this.init();
    const { buffer, productId, filename, mimeType, order } = options;

    const safeFilename = `${Date.now()}-${order}-${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const key = `products/${productId}/${safeFilename}`;

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
        ACL: "public-read",
        CacheControl: "public, max-age=31536000, immutable",
      })
    );

    const url = `${baseUrl}/${key}`;
    return { url, key, provider: "spaces" };
  }

  /** Lee el contenido de un archivo de Spaces por su clave. */
  async read(key: string): Promise<Buffer> {
    const { client, bucket } = this.init();
    const response = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key })
    );
    if (!response.Body) {
      throw new Error(`[SpacesDriver] Respuesta vacía para key: "${key}"`);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async delete(key: string): Promise<void> {
    const { client, bucket } = this.init();
    await client.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: key })
    ).catch((err: Error) => {
      console.error(`[SpacesDriver] Error al eliminar ${key}:`, err.message);
    });
  }
}
