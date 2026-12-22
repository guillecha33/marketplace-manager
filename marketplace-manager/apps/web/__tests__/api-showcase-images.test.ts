/**
 * Tests para POST /api/showcase/images
 *
 * Sube imágenes para las diapositivas del escaparate TV.
 *
 * Cubre:
 *   - 401 sin sesión
 *   - 400 sin archivos
 *   - 400 con archivo inválido (PHP disfrazado)
 *   - 201 con JPEG válido → {url, key, provider}
 *   - 201 con múltiples archivos → array de resultados
 *   - Fallo de storage → 500 + llama compensateUploads
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

// ── Mock autenticación ─────────────────────────────────────────────────────────
vi.mock("@/lib/api-auth", () => mockApiAuth);

// ── Mock BD ────────────────────────────────────────────────────────────────────
const mockDb = {
  pendingStorageCleanup: { create: vi.fn() },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ── Mock Storage ───────────────────────────────────────────────────────────────
const mockUpload = vi.fn();
vi.mock("@/lib/storage", () => ({
  getStorageDriver: () => ({ upload: mockUpload }),
  getDriverForProvider: () => ({ delete: vi.fn().mockResolvedValue(undefined) }),
}));

// ── Mock compensateUploads ─────────────────────────────────────────────────────
const mockCompensate = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/storage-cleanup", () => ({
  compensateUploads: mockCompensate,
}));

// Importar después de los mocks
const { POST } = await import("../app/api/showcase/images/route");

// ── Helpers ────────────────────────────────────────────────────────────────────

function jpegFile(name = "foto.jpg"): File {
  const bytes = new Uint8Array(12);
  bytes[0] = 0xff; bytes[1] = 0xd8; bytes[2] = 0xff; bytes[3] = 0xe0;
  return new File([bytes], name, { type: "image/jpeg" });
}

function pngFile(name = "banner.png"): File {
  const bytes = new Uint8Array(12);
  bytes[0] = 0x89; bytes[1] = 0x50; bytes[2] = 0x4e; bytes[3] = 0x47;
  bytes[4] = 0x0d; bytes[5] = 0x0a; bytes[6] = 0x1a; bytes[7] = 0x0a;
  return new File([bytes], name, { type: "image/png" });
}

function phpFile(name = "malware.jpg"): File {
  return new File(["<?php echo 'hacked'; ?>"], name, { type: "image/jpeg" });
}

function makeRequest(files: File[]): NextRequest {
  const form = new FormData();
  for (const f of files) form.append("files", f);
  return new NextRequest("http://localhost:3000/api/showcase/images", {
    method: "POST",
    body: form,
  });
}

function fakeUploadResult(name: string, order: number) {
  return { url: `/uploads/tv/foto-${order}.jpg`, key: `tv/foto-${order}.jpg`, provider: "local" };
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe("POST /api/showcase/images", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
    mockUpload.mockResolvedValue(fakeUploadResult("img", 0));
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await POST(makeRequest([jpegFile()]));
    expect(res.status).toBe(401);
  });

  it("sin archivos → 400", async () => {
    const form = new FormData();
    const req = new NextRequest("http://localhost:3000/api/showcase/images", {
      method: "POST",
      body: form,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("archivo con magic bytes inválidos (PHP) → 400", async () => {
    const res = await POST(makeRequest([phpFile()]));
    expect(res.status).toBe(400);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("JPEG válido → 201 con url, key y provider", async () => {
    mockUpload.mockResolvedValue({ url: "/uploads/tv/foto-0.jpg", key: "tv/foto-0.jpg", provider: "local" });

    const res = await POST(makeRequest([jpegFile()]));
    expect(res.status).toBe(201);

    const data = await res.json() as { url: string; key: string; provider: string }[];
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      url: expect.stringContaining("uploads"),
      key: expect.stringContaining("tv/"),
      provider: "local",
    });
  });

  it("PNG válido → 201", async () => {
    mockUpload.mockResolvedValue({ url: "/uploads/tv/banner-0.png", key: "tv/banner-0.png", provider: "local" });

    const res = await POST(makeRequest([pngFile()]));
    expect(res.status).toBe(201);
  });

  it("múltiples archivos válidos → array con todos los resultados", async () => {
    mockUpload
      .mockResolvedValueOnce({ url: "/uploads/tv/a-0.jpg", key: "tv/a-0.jpg", provider: "local" })
      .mockResolvedValueOnce({ url: "/uploads/tv/b-1.jpg", key: "tv/b-1.jpg", provider: "local" });

    const res = await POST(makeRequest([jpegFile("a.jpg"), jpegFile("b.jpg")]));
    expect(res.status).toBe(201);

    const data = await res.json() as unknown[];
    expect(data).toHaveLength(2);
  });

  it("si storage falla → 500 y llama compensateUploads con archivos ya subidos", async () => {
    const firstResult = { url: "/uploads/tv/a-0.jpg", key: "tv/a-0.jpg", provider: "local" };
    mockUpload
      .mockResolvedValueOnce(firstResult)
      .mockRejectedValueOnce(new Error("Storage offline"));

    const res = await POST(makeRequest([jpegFile("a.jpg"), jpegFile("b.jpg")]));
    expect(res.status).toBe(500);
    // compensateUploads fue llamado con el primer archivo que ya fue subido
    expect(mockCompensate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ key: "tv/a-0.jpg" })]),
      expect.anything()
    );
  });

  it("si el lote falla antes de cualquier upload → no llama compensateUploads", async () => {
    // Ambos archivos son inválidos — falla en fase 1
    const res = await POST(makeRequest([phpFile("x.jpg"), phpFile("y.jpg")]));
    expect(res.status).toBe(400);
    expect(mockCompensate).not.toHaveBeenCalled();
  });
});
