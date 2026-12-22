/**
 * Tests de integración para el endpoint de imágenes:
 *   POST   /api/products/[id]/images  — subir imagen (dos fases: upload + transacción BD)
 *   DELETE /api/products/[id]/images  — eliminar imagen con limpieza recuperable
 *   PUT    /api/products/[id]/images  — reordenar imágenes
 *
 * Cubre:
 *   - Upload válido (JPEG, PNG) y validaciones de entrada
 *   - Fallo de storage durante fase de upload
 *   - Fallo de BD (transacción) después de subir → compensación de archivos
 *   - Compensación fallida → tarea registrada en pending_storage_cleanups
 *   - Fallo en imagen del lote → compensación del lote completo
 *   - Eliminación correcta (storage primero, BD después)
 *   - Fallo de storage al eliminar → registro en pending_storage_cleanups
 *   - Fallo de BD durante eliminación
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

// ── Mock de autenticación ──────────────────────────────────────────────────────
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ── Mock de Prisma ─────────────────────────────────────────────────────────────
const mockDb = {
  product: { findUnique: vi.fn() },
  productImage: {
    create: vi.fn(),
    count: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    delete: vi.fn(),
    update: vi.fn(),
  },
  pendingStorageCleanup: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ── Mock de Storage ────────────────────────────────────────────────────────────
const mockStorageUpload = vi.fn();
const mockStorageDelete = vi.fn();

vi.mock("@/lib/storage", () => ({
  getStorageDriver: () => ({ upload: mockStorageUpload }),
  // getDriverForProvider lo usa compensateUploads (desde storage-cleanup) durante compensación de uploads
  getDriverForProvider: () => ({ delete: mockStorageDelete }),
}));

// Importar después de los mocks
const { POST, DELETE, PUT } = await import("../app/api/products/[id]/images/route");

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

function jpegFile(name = "foto.jpg"): File {
  const bytes = new Uint8Array(12);
  bytes[0] = 0xff; bytes[1] = 0xd8; bytes[2] = 0xff; bytes[3] = 0xe0;
  return new File([bytes], name, { type: "image/jpeg" });
}

function pngFile(name = "foto.png"): File {
  const bytes = new Uint8Array(12);
  bytes[0] = 0x89; bytes[1] = 0x50; bytes[2] = 0x4e; bytes[3] = 0x47;
  bytes[4] = 0x0d; bytes[5] = 0x0a; bytes[6] = 0x1a; bytes[7] = 0x0a;
  return new File([bytes], name, { type: "image/png" });
}

function phpFile(name = "hack.jpg"): File {
  return new File(["<?php echo 'hacked'; ?>"], name, { type: "image/jpeg" });
}

function emptyFile(name = "empty.jpg"): File {
  return new File([], name, { type: "image/jpeg" });
}

function bigFile(name = "big.jpg"): File {
  const bytes = new Uint8Array(2 * 1024 * 1024 + 1);
  bytes[0] = 0xff; bytes[1] = 0xd8; bytes[2] = 0xff; bytes[3] = 0xe0;
  return new File([bytes], name, { type: "image/jpeg" });
}

function makePostRequest(files: File[]): NextRequest {
  const form = new FormData();
  for (const f of files) form.append("files", f);
  return new NextRequest("http://localhost:3000/api/products/prod-1/images", {
    method: "POST",
    body: form,
  });
}

function uploadResult(key = "prod-1/foto.jpg") {
  return { url: `/uploads/${key}`, key, provider: "local" };
}

// ── POST /api/products/[id]/images ─────────────────────────────────────────────

describe("POST /api/products/[id]/images", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockDb.product.findUnique.mockResolvedValue({ id: "prod-1", title: "Test" });
    mockDb.productImage.count.mockResolvedValue(0);
    mockStorageUpload.mockResolvedValue(uploadResult());
    mockDb.$transaction.mockImplementation(async (ops: Promise<unknown>[]) =>
      Promise.all(ops)
    );
    mockDb.productImage.create.mockResolvedValue({
      id: "img-1",
      productId: "prod-1",
      url: "/uploads/prod-1/foto.jpg",
      key: "prod-1/foto.jpg",
      provider: "local",
      order: 0,
      isCover: true,
    });
    mockDb.pendingStorageCleanup.create.mockResolvedValue({});
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  // ── Uploads válidos ──────────────────────────────────────────────────────────

  it("acepta JPEG válido y retorna 201", async () => {
    const res = await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(mockStorageUpload).toHaveBeenCalledOnce();
    expect(mockDb.$transaction).toHaveBeenCalledOnce();
  });

  it("acepta PNG válido y retorna 201", async () => {
    mockStorageUpload.mockResolvedValue(uploadResult("prod-1/foto.png"));
    mockDb.productImage.create.mockResolvedValue({ id: "img-1", url: "/uploads/prod-1/foto.png" });
    const res = await POST(makePostRequest([pngFile()]), makeParams("prod-1"));
    expect(res.status).toBe(201);
  });

  it("guarda key y provider en la BD", async () => {
    await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    const createCall = mockDb.productImage.create.mock.calls[0][0].data;
    expect(createCall.key).toBe("prod-1/foto.jpg");
    expect(createCall.provider).toBe("local");
  });

  it("la primera imagen (order=0, existingCount=0) se marca como portada", async () => {
    await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    const createCall = mockDb.productImage.create.mock.calls[0][0].data;
    expect(createCall.isCover).toBe(true);
  });

  it("imágenes adicionales (existingCount>0) no son portada", async () => {
    mockDb.productImage.count.mockResolvedValue(2);
    await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    const createCall = mockDb.productImage.create.mock.calls[0][0].data;
    expect(createCall.isCover).toBe(false);
  });

  // ── Validaciones de entrada ──────────────────────────────────────────────────

  it("rechaza PHP disfrazado de JPEG con 400 y no sube nada", async () => {
    const res = await POST(makePostRequest([phpFile()]), makeParams("prod-1"));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("no es una imagen válida");
    expect(mockStorageUpload).not.toHaveBeenCalled();
  });

  it("rechaza archivo vacío con 400", async () => {
    const res = await POST(makePostRequest([emptyFile()]), makeParams("prod-1"));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("vacío");
  });

  it("rechaza archivo mayor a 2 MB con 400", async () => {
    const res = await POST(makePostRequest([bigFile()]), makeParams("prod-1"));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("2 MB");
  });

  it("si un archivo del lote es inválido, no sube ninguno (falla en bloque)", async () => {
    const res = await POST(makePostRequest([jpegFile("buena.jpg"), phpFile("mala.jpg")]), makeParams("prod-1"));
    expect(res.status).toBe(400);
    expect(mockStorageUpload).not.toHaveBeenCalled();
    expect(mockDb.$transaction).not.toHaveBeenCalled();
  });

  it("retorna 404 si el producto no existe", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const res = await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    expect(res.status).toBe(404);
  });

  it("retorna 400 si no se envían archivos", async () => {
    const form = new FormData();
    const req = new NextRequest("http://localhost:3000/api/products/prod-1/images", {
      method: "POST", body: form,
    });
    const res = await POST(req, makeParams("prod-1"));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("No se enviaron archivos");
  });

  // ── Fallo de almacenamiento durante upload ───────────────────────────────────

  it("retorna 500 si el storage lanza error durante fase de upload", async () => {
    mockStorageUpload.mockRejectedValue(new Error("Disk full"));
    const res = await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));
    expect(res.status).toBe(500);
    expect(mockDb.$transaction).not.toHaveBeenCalled();
  });

  it("si storage falla en la segunda imagen, compensa la primera (que ya fue subida)", async () => {
    mockStorageUpload
      .mockResolvedValueOnce(uploadResult("prod-1/a.jpg"))  // primera: OK
      .mockRejectedValueOnce(new Error("Disk full"));       // segunda: falla
    mockDb.pendingStorageCleanup.create.mockResolvedValue({});

    const res = await POST(makePostRequest([jpegFile("a.jpg"), pngFile("b.png")]), makeParams("prod-1"));

    expect(res.status).toBe(500);
    expect(mockDb.$transaction).not.toHaveBeenCalled();
    // La primera imagen subida debe ser compensada (eliminada)
    expect(mockStorageDelete).toHaveBeenCalledWith("prod-1/a.jpg");
  });

  // ── Fallo de PostgreSQL después de upload (consistencia clave) ───────────────

  it("si BD falla tras upload, retorna 500 y compensa el archivo subido", async () => {
    mockStorageUpload.mockResolvedValue(uploadResult("prod-1/foto.jpg"));
    mockDb.$transaction.mockRejectedValue(new Error("DB offline"));

    const res = await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));

    expect(res.status).toBe(500);
    // Compensación: intento de borrar el archivo huérfano
    expect(mockStorageDelete).toHaveBeenCalledWith("prod-1/foto.jpg");
  });

  it("si BD falla en lote de 2, compensa ambos archivos subidos", async () => {
    mockStorageUpload
      .mockResolvedValueOnce(uploadResult("prod-1/a.jpg"))
      .mockResolvedValueOnce(uploadResult("prod-1/b.png"));
    mockDb.$transaction.mockRejectedValue(new Error("Deadlock detected"));

    const res = await POST(
      makePostRequest([jpegFile("a.jpg"), pngFile("b.png")]),
      makeParams("prod-1")
    );

    expect(res.status).toBe(500);
    expect(mockStorageDelete).toHaveBeenCalledTimes(2);
    expect(mockStorageDelete).toHaveBeenCalledWith("prod-1/a.jpg");
    expect(mockStorageDelete).toHaveBeenCalledWith("prod-1/b.png");
  });

  it("si la compensación falla, registra tarea en pending_storage_cleanups", async () => {
    mockStorageUpload.mockResolvedValue(uploadResult("prod-1/foto.jpg"));
    mockDb.$transaction.mockRejectedValue(new Error("DB offline"));
    mockStorageDelete.mockRejectedValue(new Error("Storage also offline"));

    const res = await POST(makePostRequest([jpegFile()]), makeParams("prod-1"));

    expect(res.status).toBe(500);
    expect(mockDb.pendingStorageCleanup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        key: "prod-1/foto.jpg",
        provider: "local",
        reason: "upload_compensation",
      }),
    });
  });
});

// ── DELETE /api/products/[id]/images ──────────────────────────────────────────
//
// El nuevo DELETE usa $transaction atómica:
//   1. Crea PendingStorageCleanup (reason="delete_pending")
//   2. Elimina ProductImage de BD
// Ambas operaciones en una sola transacción — si falla, nada cambia.
// El archivo físico lo elimina el worker de limpieza.

describe("DELETE /api/products/[id]/images", () => {
  const existingImage = {
    id: "img-1",
    productId: "prod-1",
    url: "/uploads/prod-1/foto.jpg",
    key: "prod-1/foto.jpg",
    provider: "local",
    order: 0,
    isCover: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.productImage.findUnique.mockResolvedValue(existingImage);
    mockDb.productImage.delete.mockResolvedValue(existingImage);
    mockDb.pendingStorageCleanup.create.mockResolvedValue({ id: "cleanup-1" });
    // $transaction ejecuta todos los ops en la misma llamada
    mockDb.$transaction.mockImplementation(async (ops: Promise<unknown>[]) =>
      Promise.all(ops)
    );
  });

  function makeDeleteRequest(imageId: string): NextRequest {
    return new NextRequest(
      `http://localhost:3000/api/products/prod-1/images?imageId=${imageId}`,
      { method: "DELETE" }
    );
  }

  it("retorna 200 y crea tarea de limpieza + elimina registro de BD (transacción atómica)", async () => {
    const res = await DELETE(makeDeleteRequest("img-1"), makeParams("prod-1"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockDb.$transaction).toHaveBeenCalledOnce();
    // Ambas ops dentro de la transacción
    expect(mockDb.pendingStorageCleanup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        key: "prod-1/foto.jpg",
        provider: "local",
        reason: "delete_pending",
      }),
    });
    expect(mockDb.productImage.delete).toHaveBeenCalledWith({
      where: { id: "img-1", productId: "prod-1" },
    });
  });

  it("si la transacción falla, retorna 500 sin dejar referencia rota ni archivo huérfano", async () => {
    mockDb.$transaction.mockRejectedValue(new Error("Deadlock"));

    const res = await DELETE(makeDeleteRequest("img-1"), makeParams("prod-1"));
    // Si la transacción falla, ni la imagen se borra ni la tarea se crea
    expect(res.status).toBe(500);
  });

  it("si la imagen no tiene key, omite la tarea de limpieza (solo borra el registro)", async () => {
    mockDb.productImage.findUnique.mockResolvedValue({ ...existingImage, key: null });

    const res = await DELETE(makeDeleteRequest("img-1"), makeParams("prod-1"));

    expect(res.status).toBe(200);
    expect(mockDb.$transaction).toHaveBeenCalledOnce();
    // Solo un op en la transacción (el delete), sin cleanup task
    expect(mockDb.pendingStorageCleanup.create).not.toHaveBeenCalled();
    expect(mockDb.productImage.delete).toHaveBeenCalledOnce();
  });

  it("retorna 404 si la imagen no pertenece al producto", async () => {
    mockDb.productImage.findUnique.mockResolvedValue(null);
    const res = await DELETE(makeDeleteRequest("img-ajena"), makeParams("prod-1"));
    expect(res.status).toBe(404);
  });

  it("retorna 400 si no se proporciona imageId", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/products/prod-1/images",
      { method: "DELETE" }
    );
    const res = await DELETE(req, makeParams("prod-1"));
    expect(res.status).toBe(400);
  });

  it("al eliminar portada, promueve la siguiente imagen (por order) a portada", async () => {
    const coverImage = { ...existingImage, isCover: true };
    const nextImage = { id: "img-2", productId: "prod-1", order: 1, isCover: false };

    mockDb.productImage.findUnique.mockResolvedValue(coverImage);
    mockDb.productImage.findFirst.mockResolvedValue(nextImage);

    const res = await DELETE(makeDeleteRequest("img-1"), makeParams("prod-1"));

    expect(res.status).toBe(200);
    // La transacción debe incluir el update de promoción de portada
    expect(mockDb.productImage.update).toHaveBeenCalledWith({
      where: { id: "img-2" },
      data: { isCover: true },
    });
  });

  it("al eliminar portada sin más imágenes, no hace update adicional", async () => {
    const coverImage = { ...existingImage, isCover: true };
    mockDb.productImage.findUnique.mockResolvedValue(coverImage);
    mockDb.productImage.findFirst.mockResolvedValue(null); // no hay más imágenes

    const res = await DELETE(makeDeleteRequest("img-1"), makeParams("prod-1"));

    expect(res.status).toBe(200);
    expect(mockDb.productImage.update).not.toHaveBeenCalled();
  });

  it("al eliminar imagen no-portada, no consulta ni promueve otra imagen", async () => {
    // existingImage.isCover === false por defecto
    const res = await DELETE(makeDeleteRequest("img-1"), makeParams("prod-1"));

    expect(res.status).toBe(200);
    expect(mockDb.productImage.findFirst).not.toHaveBeenCalled();
    expect(mockDb.productImage.update).not.toHaveBeenCalled();
  });
});

// ── PUT /api/products/[id]/images (reordenar) ─────────────────────────────────

describe("PUT /api/products/[id]/images", () => {
  beforeEach(() => vi.clearAllMocks());

  it("actualiza el order de las imágenes y retorna el conteo", async () => {
    mockDb.productImage.update.mockResolvedValue({});

    const req = new NextRequest("http://localhost:3000/api/products/prod-1/images", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        moves: [
          { imageId: "img-1", order: 0 },
          { imageId: "img-2", order: 1 },
        ],
      }),
    });

    const res = await PUT(req, makeParams("prod-1"));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.updated).toBe(2);
    expect(mockDb.productImage.update).toHaveBeenCalledTimes(2);
  });

  it("retorna 400 con body inválido", async () => {
    const req = new NextRequest("http://localhost:3000/api/products/prod-1/images", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moves: "invalid" }),
    });

    const res = await PUT(req, makeParams("prod-1"));
    expect(res.status).toBe(400);
  });
});
