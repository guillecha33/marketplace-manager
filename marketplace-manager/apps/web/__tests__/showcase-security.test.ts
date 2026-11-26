/**
 * Tests de seguridad del módulo TV en el contexto de un único dominio
 * (manager.disfracesmary.com).
 *
 * Verifica:
 * - Las rutas administrativas del showcase requieren sesión NextAuth.
 * - Las rutas del reproductor no requieren sesión NextAuth (autenticación propia).
 * - Las APIs del display no aceptan peticiones sin token de dispositivo.
 * - Las APIs del showcase no aceptan peticiones sin sesión admin.
 * - El playlist no expone información administrativa.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth, mockUnauthenticated, mockAuthenticatedSession } from "./helpers/mock-auth";
import { generateDeviceToken } from "../lib/display-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const fakePresentation = {
  id: "pres-1",
  name: "Mi televisión",
  publishedAt: new Date(),
  slides: [
    {
      id: "s1",
      type: "image",
      order: 0,
      durationMs: 10000,
      active: true,
      updatedAt: new Date("2024-01-01T00:00:00.000Z"),
      imageUrl: "/uploads/tv/foto.jpg",
      imageKey: "tv/1704067200000-0-foto.jpg",
      imageProvider: "local",
      imageCaption: "Promo",
      product: null,
    },
  ],
};

const mockDb = {
  presentation: {
    findFirst: vi.fn().mockResolvedValue(fakePresentation),
    create: vi.fn().mockResolvedValue({ id: "pres-1", name: "Mi televisión", publishedAt: null }),
    update: vi.fn().mockResolvedValue({ id: "pres-1", publishedAt: new Date() }),
  },
  slide: {
    findMany: vi.fn().mockResolvedValue([]),
    aggregate: vi.fn().mockResolvedValue({ _max: { order: -1 } }),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findUnique: vi.fn().mockResolvedValue(null),
  },
  displayDevice: {
    findFirst: vi.fn().mockResolvedValue(null),
    findMany: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    update: vi.fn().mockResolvedValue({}),
    delete: vi.fn(),
  },
  $transaction: vi.fn().mockResolvedValue([]),
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

// Importar las rutas después de los mocks
const { GET: slidesGET } = await import("../app/api/showcase/slides/route");
const { GET: publishGET } = await import("../app/api/showcase/publish/route");
const { GET: devicesGET } = await import("../app/api/showcase/devices/route");
const { GET: playlistGET } = await import("../app/api/display/playlist/route");

function makeReq(url: string, method = "GET", cookies?: Record<string, string>) {
  const headers: Record<string, string> = {};
  if (cookies) {
    headers["Cookie"] = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  return new NextRequest(`http://localhost:3000${url}`, { method, headers });
}

// ── Rutas administrativas requieren NextAuth ──────────────────────────────────

describe("Rutas administrativas del showcase — requieren sesión NextAuth", () => {
  it("GET /api/showcase/slides → 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await slidesGET(makeReq("/api/showcase/slides"));
    expect(res.status).toBe(401);
  });

  it("GET /api/showcase/publish → 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await publishGET(makeReq("/api/showcase/publish"));
    expect(res.status).toBe(401);
  });

  it("GET /api/showcase/devices → 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await devicesGET(makeReq("/api/showcase/devices"));
    expect(res.status).toBe(401);
  });
});

describe("Rutas administrativas del showcase — accesibles con sesión", () => {
  it("GET /api/showcase/slides → 200 con sesión admin", async () => {
    mockAuthenticatedSession("ADMIN");
    const res = await slidesGET(makeReq("/api/showcase/slides"));
    expect(res.status).toBe(200);
  });

  it("GET /api/showcase/devices → 200 con sesión admin", async () => {
    mockAuthenticatedSession("ADMIN");
    const res = await devicesGET(makeReq("/api/showcase/devices"));
    expect(res.status).toBe(200);
  });
});

// ── Rutas del display — sin sesión admin, con autenticación propia ─────────────

describe("API del display — autenticación propia del dispositivo", () => {
  it("GET /api/display/playlist → 401 sin cookie de dispositivo", async () => {
    const res = await playlistGET(makeReq("/api/display/playlist"));
    expect(res.status).toBe(401);
  });

  it("GET /api/display/playlist → 401 con token inválido (hash no coincide)", async () => {
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": "token-incorrecto" })
    );
    expect(res.status).toBe(401);
  });

  it("GET /api/display/playlist → 401 si dispositivo está revocado (active=false)", async () => {
    // findFirst retorna null porque la query incluye active: true
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": "cualquier-token" })
    );
    expect(res.status).toBe(401);
  });

  it("GET /api/display/playlist → 200 con token válido", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      name: "Mi televisión",
      active: true,
      tokenHash,
      lastSeenAt: null,
      presentation: fakePresentation,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    expect(res.status).toBe(200);
  });
});

// ── Playlist no expone información administrativa ─────────────────────────────

describe("Playlist — proyección mínima sin datos sensibles", () => {
  it("respuesta no contiene tokenHash ni pairingCodeHash", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      name: "Mi televisión",
      active: true,
      tokenHash,
      lastSeenAt: null,
      presentation: fakePresentation,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    const body = JSON.stringify(await res.json());

    expect(body).not.toContain("tokenHash");
    expect(body).not.toContain("pairingCode");
    expect(body).not.toContain("passwordHash");
  });

  it("slides de imagen incluyen imageUrl de proxy autenticado", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      name: "Mi televisión",
      active: true,
      tokenHash,
      lastSeenAt: null,
      presentation: fakePresentation,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    const data = await res.json();
    const imageSlide = data.slides.find((s: { type: string }) => s.type === "image");
    expect(imageSlide).toBeDefined();
    expect(imageSlide.imageUrl).toBeTruthy();
    // La URL debe ser el proxy autenticado, nunca una ruta interna
    expect(imageSlide.imageUrl).toMatch(/^\/api\/display\/assets\//);
    expect(imageSlide.imageUrl).not.toContain("../");
    expect(imageSlide.imageUrl).not.toContain("base64");
    expect(imageSlide.imageUrl).not.toContain("/uploads/");
  });

  it("slides de producto no incluyen 'stock' ni 'disponible'", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const presentationWithProduct = {
      ...fakePresentation,
      slides: [
        {
          id: "s2",
          type: "product",
          order: 0,
          durationMs: 10000,
          active: true,
          updatedAt: new Date("2024-01-01T00:00:00.000Z"),
          imageUrl: null,
          imageCaption: null,
          product: {
            id: "prod-1",
            title: "Disfraz de Bruja",
            price: 350,
            salePrice: null,
            images: [{ url: "/uploads/prod-1/foto.jpg", isCover: true, key: "prod-1/1704067200000-0-foto.jpg" }],
          },
        },
      ],
    };

    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1",
      name: "Mi televisión",
      active: true,
      tokenHash,
      lastSeenAt: null,
      presentation: presentationWithProduct,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    const data = await res.json();
    const body = JSON.stringify(data);

    // No inventar disponibilidad ni inventario
    expect(body).not.toContain('"stock"');
    expect(body).not.toContain('"disponible"');
    expect(body).not.toContain('"status"');

    const productSlide = data.slides[0];
    expect(productSlide.product.title).toBe("Disfraz de Bruja");
    expect(productSlide.product.price).toBe(350);
  });
});

// ── URLs de imágenes en playlist — proxy autenticado ─────────────────────────

describe("Playlist — URLs de imagen via proxy autenticado /api/display/assets/", () => {
  it("imagen de slide tipo 'image' devuelve URL de proxy con slideId", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const presWithTvImage = {
      ...fakePresentation,
      slides: [{
        id: "s-tv",
        type: "image",
        order: 0,
        durationMs: 10000,
        active: true,
        updatedAt: new Date("2024-01-01T00:00:00.000Z"),
        imageUrl: "/uploads/tv/1234567890-0-promo.jpg",
        imageKey: "tv/1234567890-0-promo.jpg",
        imageProvider: "local",
        imageCaption: null,
        product: null,
      }],
    };
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1", name: "TV", active: true, tokenHash,
      lastSeenAt: null, presentation: presWithTvImage,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    const data = await res.json();
    const slide = data.slides[0];

    // La URL debe ser el proxy autenticado con versión SHA-256 hex (64 chars), no una ruta /uploads/ directa
    expect(slide.imageUrl).toMatch(/^\/api\/display\/assets\/s-tv\?v=[0-9a-f]{64}$/);
    expect(slide.imageUrl).not.toContain("/uploads/");
  });

  it("imagen de slide tipo 'product' devuelve URL de proxy con slideId", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const presWithProductImage = {
      ...fakePresentation,
      slides: [{
        id: "s-prod",
        type: "product",
        order: 0,
        durationMs: 10000,
        active: true,
        updatedAt: new Date("2024-01-01T00:00:00.000Z"),
        imageUrl: null,
        imageCaption: null,
        product: {
          id: "clxyz123",
          title: "Disfraz",
          price: 300,
          salePrice: null,
          images: [{ url: "/uploads/clxyz123/foto.jpg", isCover: true, key: "clxyz123/1706745600000-0-foto.jpg", provider: "local" }],
        },
      }],
    };
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1", name: "TV", active: true, tokenHash,
      lastSeenAt: null, presentation: presWithProductImage,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    const data = await res.json();
    const productUrl = data.slides[0].product.imageUrl;

    // URL debe ser el proxy con versión SHA-256 hex (64 chars), no una ruta interna
    expect(productUrl).toMatch(/^\/api\/display\/assets\/s-prod\?v=[0-9a-f]{64}$/);
    expect(productUrl).not.toContain("/uploads/");
  });

  it("imagen nula (sin imageUrl) devuelve null en playlist", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const presWithNullImage = {
      ...fakePresentation,
      slides: [{
        id: "s-null",
        type: "image",
        order: 0,
        durationMs: 10000,
        active: true,
        updatedAt: new Date("2024-01-01T00:00:00.000Z"),
        imageUrl: null,
        imageKey: null,
        imageProvider: null,
        imageCaption: null,
        product: null,
      }],
    };
    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1", name: "TV", active: true, tokenHash,
      lastSeenAt: null, presentation: presWithNullImage,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", { "display-token": token })
    );
    const data = await res.json();
    expect(data.slides[0].imageUrl).toBeNull();
  });
});

// ── Versionado de URLs — SHA-256(provider:key) ───────────────────────────────
// Versión unificada para ambos tipos de slide.
// versionFromImageMeta(provider, key) = SHA-256("{provider}:{key}") — 64 hex.

import { createHash } from "crypto";
function versionFromImageMeta(provider: string | null, key: string | null): string {
  if (!provider || !key) return "0";
  return createHash("sha256").update(`${provider}:${key}`).digest("hex");
}

describe("Playlist — versionado de caché por tipo de slide", () => {
  it("slide tipo 'image': versión proviene de SHA-256(imageProvider:imageKey)", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const imageProvider = "local";
    const imageKey = "tv/1718447400000-0-promo.jpg";

    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1", name: "TV", active: true, tokenHash, lastSeenAt: null,
      presentation: {
        ...fakePresentation,
        slides: [{
          id: "s-img",
          type: "image",
          order: 0,
          durationMs: 10000,
          active: true,
          updatedAt: new Date("2024-06-15T10:30:00.000Z"),
          imageUrl: "/uploads/tv/promo.jpg",
          imageKey,
          imageProvider,
          imageCaption: null,
          product: null,
        }],
      },
    });

    const res = await playlistGET(makeReq("/api/display/playlist", "GET", { "display-token": token }));
    const data = await res.json();
    const expectedV = versionFromImageMeta(imageProvider, imageKey);
    expect(data.slides[0].imageUrl).toBe(`/api/display/assets/s-img?v=${expectedV}`);
    // La versión es hex SHA-256 (64 chars)
    expect(expectedV).toMatch(/^[0-9a-f]{64}$/);
  });

  it("slide tipo 'product': versión proviene de SHA-256(cover.provider:cover.key) (no de Slide.updatedAt)", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const slideUpdatedAt = new Date("2024-01-01T00:00:00.000Z");
    const imageKey = "prod-1/1726847100000-0-foto.jpg";
    const imageProvider = "local";

    mockDb.displayDevice.findFirst.mockResolvedValue({
      id: "dev-1", name: "TV", active: true, tokenHash, lastSeenAt: null,
      presentation: {
        ...fakePresentation,
        slides: [{
          id: "s-prod",
          type: "product",
          order: 0,
          durationMs: 10000,
          active: true,
          updatedAt: slideUpdatedAt,
          imageUrl: null,
          imageKey: null,
          imageProvider: null,
          imageCaption: null,
          product: {
            id: "prod-1", title: "Disfraz", price: 300, salePrice: null,
            images: [{ url: "/uploads/prod-1/foto.jpg", isCover: true, key: imageKey, provider: imageProvider }],
          },
        }],
      },
    });

    const res = await playlistGET(makeReq("/api/display/playlist", "GET", { "display-token": token }));
    const data = await res.json();
    const expectedV = versionFromImageMeta(imageProvider, imageKey);

    expect(data.slides[0].product.imageUrl).toBe(`/api/display/assets/s-prod?v=${expectedV}`);
    // No depende de Slide.updatedAt
    expect(data.slides[0].product.imageUrl).not.toContain(`v=${slideUpdatedAt.getTime()}`);
  });

  it("misma imagen (mismo provider + key) → misma versión (caché válida)", async () => {
    const provider = "local";
    const key = "tv/1718447400000-0-promo.jpg";
    const v1 = versionFromImageMeta(provider, key);
    const v2 = versionFromImageMeta(provider, key);
    expect(v1).toBe(v2);
  });

  it("si se reemplaza ProductImage (key cambia) sin tocar Slide.updatedAt, la URL cambia", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const slideUpdatedAt = new Date("2024-01-01T00:00:00.000Z");

    // Primera consulta: imagen original con key v1
    const keyV1 = "prod-1/1714521600000-0-v1.jpg";
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      id: "dev-1", name: "TV", active: true, tokenHash, lastSeenAt: null,
      presentation: {
        ...fakePresentation,
        slides: [{
          id: "s-prod", type: "product", order: 0, durationMs: 10000, active: true,
          updatedAt: slideUpdatedAt, imageUrl: null, imageKey: null, imageProvider: null, imageCaption: null,
          product: {
            id: "prod-1", title: "Disfraz", price: 300, salePrice: null,
            images: [{ url: "/uploads/prod-1/v1.jpg", isCover: true, key: keyV1, provider: "local" }],
          },
        }],
      },
    });
    const res1 = await playlistGET(makeReq("/api/display/playlist", "GET", { "display-token": token }));
    const url1 = (await res1.json()).slides[0].product.imageUrl;

    // Segunda consulta: misma diapositiva (Slide.updatedAt igual), pero imagen reemplazada
    const keyV2 = "prod-1/1727740800000-0-v2.jpg"; // key diferente → versión diferente
    mockDb.displayDevice.findFirst.mockResolvedValueOnce({
      id: "dev-1", name: "TV", active: true, tokenHash, lastSeenAt: null,
      presentation: {
        ...fakePresentation,
        slides: [{
          id: "s-prod", type: "product", order: 0, durationMs: 10000, active: true,
          updatedAt: slideUpdatedAt, // mismo — Slide no fue modificado
          imageUrl: null, imageKey: null, imageProvider: null, imageCaption: null,
          product: {
            id: "prod-1", title: "Disfraz", price: 300, salePrice: null,
            images: [{ url: "/uploads/prod-1/v2.jpg", isCover: true, key: keyV2, provider: "local" }],
          },
        }],
      },
    });
    const res2 = await playlistGET(makeReq("/api/display/playlist", "GET", { "display-token": token }));
    const url2 = (await res2.json()).slides[0].product.imageUrl;

    // Las URLs deben ser diferentes aunque Slide.updatedAt sea idéntico
    expect(url1).not.toBe(url2);
    expect(url1).toContain(`v=${versionFromImageMeta("local", keyV1)}`);
    expect(url2).toContain(`v=${versionFromImageMeta("local", keyV2)}`);
  });
});
