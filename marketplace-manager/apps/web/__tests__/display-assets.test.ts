/**
 * Tests para GET /api/display/assets/[id]
 *
 * Verifica:
 * - 401 sin cookie.
 * - 401 con token revocado/inválido.
 * - 404 si el slide no pertenece a la presentación del dispositivo.
 * - 404 si el slide no tiene key de imagen.
 * - 200 con LocalDriver (mock de readFile).
 * - 200 con SpacesDriver (mock de GetObjectCommand).
 * - Headers de seguridad: Cache-Control: private, X-Content-Type-Options: nosniff.
 * - Content-Type inferido correctamente de la extensión.
 * - Sin SSRF: el proxy usa la key almacenada en BD, nunca parámetros del cliente.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { generateDeviceToken } from "../lib/display-auth";

// ── Mock de base de datos ─────────────────────────────────────────────────────

const mockDb = {
  displayDevice: {
    findFirst: vi.fn(),
  },
  presentation: {
    findFirst: vi.fn().mockResolvedValue(null),
  },
  slide: {
    findFirst: vi.fn(),
  },
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

// ── Mock de StorageDriver ─────────────────────────────────────────────────────

const mockLocalRead = vi.fn();
const mockSpacesRead = vi.fn();

vi.mock("@/lib/storage/local-driver", () => ({
  LocalDriver: vi.fn().mockImplementation(() => ({
    upload: vi.fn(),
    delete: vi.fn(),
    read: mockLocalRead,
  })),
}));

vi.mock("@/lib/storage/spaces-driver", () => ({
  SpacesDriver: vi.fn().mockImplementation(() => ({
    upload: vi.fn(),
    delete: vi.fn(),
    read: mockSpacesRead,
  })),
}));

// ── Importar ruta después de los mocks ────────────────────────────────────────

const { GET: assetsGET } = await import(
  "../app/api/display/assets/[id]/route"
);

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeReq(slideId: string, cookies?: Record<string, string>) {
  const headers: Record<string, string> = {};
  if (cookies) {
    headers["Cookie"] = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  return new NextRequest(`http://localhost:3000/api/display/assets/${slideId}`, {
    method: "GET",
    headers,
  });
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const fakeImageBuffer = Buffer.from("fake-image-bytes");

const fakeDevice = {
  id: "dev-1",
  presentation: {
    id: "pres-1",
    publishedAt: new Date(),
  },
};

const fakeImageSlide = {
  id: "slide-img-1",
  type: "image",
  imageKey: "tv/1234567890-0-promo.jpg",
  imageProvider: "local",
  product: null,
};

const fakeProductSlide = {
  id: "slide-prod-1",
  type: "product",
  imageKey: null,
  imageProvider: null,
  product: {
    images: [{ key: "products/prod-1/1234567890-0-foto.jpg", provider: "local" }],
  },
};

const fakeSpacesSlide = {
  id: "slide-spaces-1",
  type: "image",
  imageKey: "products/spaces-prod/1234567890-0-foto.webp",
  imageProvider: "spaces",
  product: null,
};

// ── Tests: autenticación ──────────────────────────────────────────────────────

describe("GET /api/display/assets/[id] — autenticación", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna 401 sin cookie", async () => {
    const res = await assetsGET(makeReq("slide-img-1"), makeParams("slide-img-1"));
    expect(res.status).toBe(401);
  });

  it("retorna 401 con token inválido (hash no coincide)", async () => {
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": "token-invalido" }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(401);
  });

  it("retorna 401 si dispositivo está revocado (active=false)", async () => {
    // findFirst retorna null porque active:true no se cumple
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    const { token } = generateDeviceToken();
    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(401);
  });
});

// ── Tests: autorización de slide ──────────────────────────────────────────────

describe("GET /api/display/assets/[id] — autorización del slide", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna 404 si el slide no pertenece a la presentación del dispositivo", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    // slide.findFirst retorna null → pertenece a otra presentación
    mockDb.slide.findFirst.mockResolvedValue(null);

    const res = await assetsGET(
      makeReq("slide-de-otra-pres", { "display-token": token }),
      makeParams("slide-de-otra-pres")
    );
    expect(res.status).toBe(404);
  });

  it("retorna 404 si no hay presentación publicada para el dispositivo", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      presentation: null, // sin presentación asignada
      tokenHash,
    });
    mockDb.presentation.findFirst.mockResolvedValue(null); // sin global

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(404);
  });

  it("retorna 404 si el slide no tiene key (imagen no subida)", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue({
      ...fakeImageSlide,
      imageKey: null,
    });

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(404);
  });

  it("retorna 404 si slide de producto no tiene imágenes", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue({
      ...fakeProductSlide,
      product: { images: [] },
    });

    const res = await assetsGET(
      makeReq("slide-prod-1", { "display-token": token }),
      makeParams("slide-prod-1")
    );
    expect(res.status).toBe(404);
  });
});

// ── Tests: servicio de imagen ─────────────────────────────────────────────────

describe("GET /api/display/assets/[id] — servicio de imagen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLocalRead.mockResolvedValue(fakeImageBuffer);
    mockSpacesRead.mockResolvedValue(fakeImageBuffer);
  });

  it("sirve imagen de slide tipo 'image' con LocalDriver → 200", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeImageSlide);

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(200);
    const body = await res.arrayBuffer();
    expect(Buffer.from(body)).toEqual(fakeImageBuffer);
  });

  it("sirve imagen de slide tipo 'product' con LocalDriver → 200", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeProductSlide);

    const res = await assetsGET(
      makeReq("slide-prod-1", { "display-token": token }),
      makeParams("slide-prod-1")
    );
    expect(res.status).toBe(200);
    expect(mockLocalRead).toHaveBeenCalledWith(
      "products/prod-1/1234567890-0-foto.jpg"
    );
  });

  it("sirve imagen con SpacesDriver → 200", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeSpacesSlide);

    const res = await assetsGET(
      makeReq("slide-spaces-1", { "display-token": token }),
      makeParams("slide-spaces-1")
    );
    expect(res.status).toBe(200);
    expect(mockSpacesRead).toHaveBeenCalledWith(
      "products/spaces-prod/1234567890-0-foto.webp"
    );
  });

  it("usa fallback a presentación global si dispositivo no tiene presentación propia", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      presentation: null,
      tokenHash,
    });
    mockDb.presentation.findFirst.mockResolvedValue({ id: "global-pres-1" });
    mockDb.slide.findFirst.mockResolvedValue({
      ...fakeImageSlide,
      id: "slide-global-1",
    });

    const res = await assetsGET(
      makeReq("slide-global-1", { "display-token": token }),
      makeParams("slide-global-1")
    );
    expect(res.status).toBe(200);
    // La query al slide debe usar la presentación global
    expect(mockDb.slide.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ presentationId: "global-pres-1" }),
      })
    );
  });

  it("retorna 404 si el StorageDriver no encuentra el archivo", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeImageSlide);
    mockLocalRead.mockRejectedValue(
      Object.assign(new Error("ENOENT"), { code: "ENOENT" })
    );

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(404);
  });
});

// ── Tests: headers de seguridad ───────────────────────────────────────────────

describe("GET /api/display/assets/[id] — headers de seguridad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLocalRead.mockResolvedValue(fakeImageBuffer);
  });

  it("no incluye caché pública (Cache-Control: private)", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeImageSlide);

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.status).toBe(200);
    const cc = res.headers.get("Cache-Control") ?? "";
    expect(cc).toContain("private");
    expect(cc).not.toContain("public");
  });

  it("incluye X-Content-Type-Options: nosniff", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeImageSlide);

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("infiere Content-Type correcto para .jpg → image/jpeg", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeImageSlide); // key termina en .jpg

    const res = await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("infiere Content-Type correcto para .webp → image/webp", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeSpacesSlide); // key termina en .webp
    mockSpacesRead.mockResolvedValue(fakeImageBuffer);

    const res = await assetsGET(
      makeReq("slide-spaces-1", { "display-token": token }),
      makeParams("slide-spaces-1")
    );
    expect(res.headers.get("Content-Type")).toBe("image/webp");
  });

  it("usa la key de BD — no parámetros del cliente (anti-SSRF)", async () => {
    // Aunque el slideId en la URL sea "slide-img-1", la key que se pasa
    // al driver es la que viene de la BD, no de la URL.
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });
    mockDb.slide.findFirst.mockResolvedValue(fakeImageSlide);

    await assetsGET(
      makeReq("slide-img-1", { "display-token": token }),
      makeParams("slide-img-1")
    );

    // El driver debe recibir la key de BD, no algo derivado de la URL
    expect(mockLocalRead).toHaveBeenCalledWith("tv/1234567890-0-promo.jpg");
    expect(mockLocalRead).not.toHaveBeenCalledWith(
      expect.stringContaining("slide-img-1")
    );
  });
});
