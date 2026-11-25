/**
 * POST /api/showcase/images
 * Sube imágenes promocionales para las diapositivas del escaparate TV.
 *
 * Reutiliza exactamente el mismo pipeline que /api/products/[id]/images:
 *   Fase 1: validar todos los archivos (magic bytes, tamaño, MIME)
 *   Fase 2: subir al storage con productId="tv" (namespace separado)
 *   Fase 3: compensar si falla
 *
 * No crea Slide — solo sube el archivo y devuelve { url, key, provider }.
 * El cliente crea el Slide llamando a POST /api/showcase/slides.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { getStorageDriver } from "@/lib/storage";
import { validateImageBuffer } from "@/lib/image-validator";
import { compensateUploads } from "@/lib/storage-cleanup";
import type { UploadedFile } from "@/lib/storage";

// Namespace de almacenamiento para imágenes TV (carpeta "tv/" dentro de uploads)
const TV_STORAGE_ID = "tv";

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const formData = await request.formData();
    const files = formData.getAll("files") as File[];

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No se enviaron archivos" }, { status: 400 });
    }

    // ── Fase 1: validar todos los archivos antes de subir ninguno ──────────
    const validatedFiles: { file: File; buffer: Buffer; mimeType: string }[] = [];
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = validateImageBuffer(buffer, file.type, file.name);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      validatedFiles.push({ file, buffer, mimeType: result.mimeType });
    }

    const storage = getStorageDriver();

    // ── Fase 2: subir todos los archivos al almacenamiento ─────────────────
    const uploadedFiles: Array<{ result: UploadedFile; order: number }> = [];
    try {
      for (let i = 0; i < validatedFiles.length; i++) {
        const { file, buffer, mimeType } = validatedFiles[i];
        const result = await storage.upload({
          buffer,
          productId: TV_STORAGE_ID,
          filename: file.name,
          mimeType,
          order: i,
        });
        uploadedFiles.push({ result, order: i });
      }
    } catch (uploadErr) {
      if (uploadedFiles.length > 0) {
        await compensateUploads(uploadedFiles.map((u) => u.result), db);
      }
      throw uploadErr;
    }

    // Devolver los datos de cada archivo subido para que el cliente cree el Slide
    return NextResponse.json(
      uploadedFiles.map(({ result }) => ({
        url: result.url,
        key: result.key,
        provider: result.provider,
      })),
      { status: 201 }
    );
  } catch (error) {
    console.error("Error al subir imagen TV:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al subir imágenes" }, { status: 500 });
  }
}
