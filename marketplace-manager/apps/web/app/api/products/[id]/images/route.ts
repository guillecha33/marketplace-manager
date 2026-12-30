import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { getStorageDriver } from "@/lib/storage";
import { validateImageBuffer } from "@/lib/image-validator";
import { compensateUploads } from "@/lib/storage-cleanup";
import type { UploadedFile } from "@/lib/storage";
import { z } from "zod";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;

    const product = await db.product.findUnique({ where: { id } });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    // CATALOG_MANAGER gestiona el catálogo completo — sin restricción de ownership.
    // Roles futuros con permisos más limitados deberían verificar createdById aquí.

    const formData = await request.formData();
    const files = formData.getAll("files") as File[];

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No se enviaron archivos" }, { status: 400 });
    }

    // ── Fase 1: validar todos los archivos antes de subir ninguno ──────────────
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
    const existingCount = await db.productImage.count({ where: { productId: id } });

    // ── Fase 2: subir todos los archivos al almacenamiento ─────────────────────
    // Si falla cualquier subida, se compensan los archivos ya subidos en esta fase.
    const uploadedFiles: Array<{ result: UploadedFile; order: number }> = [];
    try {
      for (let i = 0; i < validatedFiles.length; i++) {
        const { file, buffer, mimeType } = validatedFiles[i];
        const result = await storage.upload({
          buffer,
          productId: id,
          filename: file.name,
          mimeType,
          order: existingCount + i,
        });
        uploadedFiles.push({ result, order: existingCount + i });
      }
    } catch (uploadErr) {
      if (uploadedFiles.length > 0) {
        await compensateUploads(uploadedFiles.map((u) => u.result), db);
      }
      throw uploadErr;
    }

    // ── Fase 3: registrar todos en BD (transacción atómica) ────────────────────
    // Si la transacción falla, se compensan TODOS los archivos subidos en la fase 2:
    // ninguno tiene registro en BD, todos son huérfanos.
    let savedImages;
    try {
      savedImages = await db.$transaction(
        uploadedFiles.map(({ result, order }, i) =>
          db.productImage.create({
            data: {
              productId: id,
              url: result.url,
              key: result.key,
              provider: result.provider,
              order,
              isCover: existingCount === 0 && i === 0,
            },
          })
        )
      );
    } catch (dbErr) {
      await compensateUploads(uploadedFiles.map((u) => u.result), db);
      throw dbErr;
    }

    // Encolar sync de imágenes (Transactional Outbox)
    if (product.disfracesMaryCopyId) {
      const { enqueueSync } = await import("@/lib/sync-events");
      await enqueueSync(id, "push", "manager");
    }

    return NextResponse.json(savedImages, { status: 201 });
  } catch (error) {
    console.error("Error al subir imagen:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al subir imágenes" }, { status: 500 });
  }
}

const reorderSchema = z.object({
  moves: z.array(z.object({ imageId: z.string(), order: z.number().int().min(0) })),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const { moves } = reorderSchema.parse(await request.json());

    await Promise.all(
      moves.map(({ imageId, order }) =>
        db.productImage.update({
          where: { id: imageId, productId: id },
          data: { order },
        })
      )
    );

    return NextResponse.json({ updated: moves.length });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al reordenar:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al reordenar imágenes" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;
    const imageId = new URL(request.url).searchParams.get("imageId");

    if (!imageId) {
      return NextResponse.json({ error: "imageId requerido" }, { status: 400 });
    }

    // CATALOG_MANAGER gestiona el catálogo completo — sin restricción de ownership.
    // Roles futuros con permisos más limitados deberían verificar createdById aquí.

    const image = await db.productImage.findUnique({
      where: { id: imageId, productId: id },
    });
    if (!image) {
      return NextResponse.json({ error: "Imagen no encontrada" }, { status: 404 });
    }

    // Si es la portada, buscar la siguiente imagen por order para promoverla.
    // Se resuelve antes de la transacción para incluir el update en la misma operación atómica.
    const nextCover = image.isCover
      ? await db.productImage.findFirst({
          where: { productId: id, id: { not: imageId } },
          orderBy: { order: "asc" },
          select: { id: true },
        })
      : null;

    // DELETE atómico: en una sola transacción PostgreSQL se elimina el registro de BD
    // y se crea la tarea de limpieza del archivo.
    //
    // Garantías:
    //   - Si la transacción falla → la imagen sigue en BD y el archivo intacto (sin referencia rota).
    //   - Si la transacción tiene éxito → la imagen desaparece del catálogo inmediatamente.
    //     El archivo físico lo eliminará el worker de limpieza (runPendingCleanups).
    //   - Si el worker falla → la tarea queda en pending_storage_cleanups para reintento.
    //   - El archivo nunca se reutiliza con la misma clave (timestamp en el nombre).
    //   - Si era portada, la siguiente imagen (por order) se promueve automáticamente a portada.
    await db.$transaction([
      ...(image.key
        ? [
            db.pendingStorageCleanup.create({
              data: {
                key: image.key,
                provider: image.provider ?? "local",
                reason: "delete_pending",
              },
            }),
          ]
        : []),
      db.productImage.delete({ where: { id: imageId, productId: id } }),
      ...(nextCover
        ? [db.productImage.update({ where: { id: nextCover.id }, data: { isCover: true } })]
        : []),
    ]);

    // Encolar sync tras eliminar imagen
    const prod = await db.product.findUnique({ where: { id }, select: { disfracesMaryCopyId: true } });
    if (prod?.disfracesMaryCopyId) {
      const { enqueueSync } = await import("@/lib/sync-events");
      await enqueueSync(id, "push", "manager");
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error al eliminar imagen:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar imagen" }, { status: 500 });
  }
}
