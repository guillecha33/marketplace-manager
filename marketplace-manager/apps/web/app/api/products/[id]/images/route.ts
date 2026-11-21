import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { z } from "zod";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const { id } = await params;

    // Verify product exists
    const product = await db.product.findUnique({ where: { id } });
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const formData = await request.formData();
    const files = formData.getAll("files") as File[];

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No se enviaron archivos" }, { status: 400 });
    }

    const MAX_SIZE = 2 * 1024 * 1024; // 2 MB
    const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        return NextResponse.json(
          { error: `Tipo de archivo no permitido: ${file.type}. Solo se aceptan JPEG, PNG, WebP y GIF.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_SIZE) {
        return NextResponse.json(
          { error: `El archivo "${file.name}" supera el límite de 2 MB.` },
          { status: 400 }
        );
      }
    }

    // Create upload directory
    const uploadDir = join(process.cwd(), "public", "uploads", id);
    await mkdir(uploadDir, { recursive: true });

    // Get current image count for ordering
    const existingCount = await db.productImage.count({ where: { productId: id } });

    const savedImages = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      const filename = `${Date.now()}-${i}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
      const filepath = join(uploadDir, filename);
      await writeFile(filepath, buffer);

      const url = `/uploads/${id}/${filename}`;
      const isFirstImage = existingCount === 0 && i === 0;

      const image = await db.productImage.create({
        data: {
          productId: id,
          url,
          order: existingCount + i,
          isCover: isFirstImage,
        },
      });

      savedImages.push(image);
    }

    return NextResponse.json(savedImages, { status: 201 });
  } catch (error) {
    console.error("Error uploading images:", error instanceof Error ? error.message : String(error));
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
    const body = await request.json();
    const { moves } = reorderSchema.parse(body);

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
    console.error("Error reordering images:", error instanceof Error ? error.message : String(error));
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
    const { searchParams } = new URL(request.url);
    const imageId = searchParams.get("imageId");

    if (!imageId) {
      return NextResponse.json({ error: "imageId requerido" }, { status: 400 });
    }

    await db.productImage.delete({ where: { id: imageId, productId: id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting image:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al eliminar imagen" }, { status: 500 });
  }
}
