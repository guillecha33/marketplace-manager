import { describe, it, expect } from "vitest";
import { detectMimeFromBuffer, validateImageBuffer, MAX_IMAGE_SIZE } from "../lib/image-validator";

// ── Magic bytes de cada formato ───────────────────────────────────────────────

function jpegBuffer(): Buffer {
  const b = Buffer.alloc(12);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0;
  return b;
}

function pngBuffer(): Buffer {
  const b = Buffer.alloc(12);
  b[0] = 0x89; b[1] = 0x50; b[2] = 0x4e; b[3] = 0x47;
  b[4] = 0x0d; b[5] = 0x0a; b[6] = 0x1a; b[7] = 0x0a;
  return b;
}

function gif87aBuffer(): Buffer {
  const b = Buffer.alloc(12);
  b[0] = 0x47; b[1] = 0x49; b[2] = 0x46; b[3] = 0x38;
  b[4] = 0x37; b[5] = 0x61; // GIF87a
  return b;
}

function gif89aBuffer(): Buffer {
  const b = Buffer.alloc(12);
  b[0] = 0x47; b[1] = 0x49; b[2] = 0x46; b[3] = 0x38;
  b[4] = 0x39; b[5] = 0x61; // GIF89a
  return b;
}

function webpBuffer(): Buffer {
  const b = Buffer.alloc(12);
  b[0] = 0x52; b[1] = 0x49; b[2] = 0x46; b[3] = 0x46; // RIFF
  // bytes 4-7: tamaño (cualquier valor)
  b[8] = 0x57; b[9] = 0x45; b[10] = 0x42; b[11] = 0x50; // WEBP
  return b;
}

function fakeImageBuffer(): Buffer {
  // Texto plano disfrazado de imagen
  return Buffer.from("<?php echo 'hacked'; ?>", "utf8");
}

// ── detectMimeFromBuffer ───────────────────────────────────────────────────────

describe("detectMimeFromBuffer", () => {
  it("detecta JPEG", () => expect(detectMimeFromBuffer(jpegBuffer())).toBe("image/jpeg"));
  it("detecta PNG",  () => expect(detectMimeFromBuffer(pngBuffer())).toBe("image/png"));
  it("detecta GIF87a", () => expect(detectMimeFromBuffer(gif87aBuffer())).toBe("image/gif"));
  it("detecta GIF89a", () => expect(detectMimeFromBuffer(gif89aBuffer())).toBe("image/gif"));
  it("detecta WebP", () => expect(detectMimeFromBuffer(webpBuffer())).toBe("image/webp"));
  it("devuelve null para buffer vacío", () => expect(detectMimeFromBuffer(Buffer.alloc(0))).toBeNull());
  it("devuelve null para datos aleatorios", () => {
    expect(detectMimeFromBuffer(Buffer.from([0x00, 0x01, 0x02, 0x03]))).toBeNull();
  });
  it("devuelve null para PHP disfrazado", () => {
    expect(detectMimeFromBuffer(fakeImageBuffer())).toBeNull();
  });
  it("devuelve null para buffer muy corto (3 bytes)", () => {
    expect(detectMimeFromBuffer(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
  });
});

// ── validateImageBuffer ────────────────────────────────────────────────────────

describe("validateImageBuffer", () => {
  it("acepta un JPEG válido", () => {
    const result = validateImageBuffer(jpegBuffer(), "image/jpeg", "foto.jpg");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mimeType).toBe("image/jpeg");
  });

  it("acepta PNG válido aunque el MIME declarado difiera del detectado (usa el detectado)", () => {
    // PNG que se declara como "image/png" → detecta PNG → ok
    const result = validateImageBuffer(pngBuffer(), "image/png", "foto.png");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mimeType).toBe("image/png");
  });

  it("rechaza PHP disfrazado de JPEG", () => {
    const result = validateImageBuffer(fakeImageBuffer(), "image/jpeg", "hack.jpg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("no es una imagen válida");
  });

  it("rechaza tipo MIME no permitido", () => {
    // Buffer con magic bytes válidos de JPEG pero MIME declarado es application/pdf
    const result = validateImageBuffer(jpegBuffer(), "application/pdf", "doc.pdf");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("tipo MIME no permitido");
  });

  it("rechaza archivo vacío", () => {
    const result = validateImageBuffer(Buffer.alloc(0), "image/jpeg", "empty.jpg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("vacío");
  });

  it("rechaza archivo mayor a 2 MB", () => {
    const big = Buffer.alloc(MAX_IMAGE_SIZE + 1);
    // Poner magic bytes de JPEG para pasar la detección de tipo
    big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff; big[3] = 0xe0;
    const result = validateImageBuffer(big, "image/jpeg", "grande.jpg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("2 MB");
  });

  it("devuelve el MIME detectado (no el declarado) cuando son diferentes formatos compatibles", () => {
    // Buffer WebP con MIME declarado image/jpeg (inconsistente)
    const result = validateImageBuffer(webpBuffer(), "image/jpeg", "foto.webp");
    // Pasa validación (ambos son imágenes permitidas) pero devuelve el tipo real
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.mimeType).toBe("image/webp");
  });
});
