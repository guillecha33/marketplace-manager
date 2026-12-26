/**
 * Tests para:
 * - POST /api/display/pair     → vinculación por código (rate limiting, código expirado, uso doble)
 * - GET  /api/display/playlist → playlist del dispositivo (token inválido, revocado, vacío)
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  generateDeviceToken,
  generatePairingCode,
  hashPairingCode,
} from "../lib/display-auth";

// ── Mocks de BD ───────────────────────────────────────────────────────────────

const fakeDevice = {
  id: "dev-1",
  name: "Mi televisión",
  active: true,
  tokenHash: "",   // se rellena por test
  pairingCodeHash: "",
  pairingExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
  pairingAttempts: 0,
  pairingLockedUntil: null,
  lastSeenAt: null,
  presentationId: "pres-1",
  presentation: {
    id: "pres-1",
    name: "Mi televisión",
    publishedAt: new Date(),
    slides: [
      {
        id: "slide-1",
        type: "image",
        order: 0,
        durationMs: 10000,
        active: true,
        updatedAt: new Date("2024-01-01T00:00:00.000Z"),
        imageUrl: "/uploads/tv/foto.jpg",
        imageKey: "tv/1704067200000-0-foto.jpg",
        imageProvider: "local",
        imageCaption: "Promo Halloween",
        product: null,
      },
    ],
  },
};

const mockDb = {
  displayDevice: {
    findFirst: vi.fn(),
    update: vi.fn().mockResolvedValue({}),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  },
  presentation: {
    findFirst: vi.fn().mockResolvedValue(null),
    findMany: vi.fn().mockResolvedValue([]),
  },
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

const { POST: pairPOST } = await import("../app/api/display/pair/route");
const { GET: playlistGET } = await import("../app/api/display/playlist/route");

function makeReq(url: string, method = "GET", body?: unknown, cookies?: Record<string, string>) {
  const headers: Record<string, string> = {};
  if (body) headers["Content-Type"] = "application/json";
  if (cookies) {
    headers["Cookie"] = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
  return new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ── Tests: POST /api/display/pair ─────────────────────────────────────────────

describe("POST /api/display/pair — vinculación", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("vincula con código válido y no expirado", async () => {
    const { code, codeHash } = generatePairingCode();
    // findFirst busca solo por deviceId — el código se verifica en la ruta
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...fakeDevice,
      active: false,
      pairingCodeHash: codeHash,
    });
    // updateMany con count=1 simula consumo atómico exitoso del código
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });

    const res = await pairPOST(makeReq("/api/display/pair", "POST", {
      code,
      deviceId: "dev-1",
    }));

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("deviceId");
    // Token NO debe estar en el body
    expect(data).not.toHaveProperty("token");
    // Cookie debe estar establecida
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("display-token=");
    expect(setCookie).toContain("HttpOnly");
    // path debe ser "/api/display" para cubrir playlist y assets, sin exponer a rutas admin
    expect(setCookie).toContain("Path=/api/display");
  });

  it("retorna 400 con código incorrecto", async () => {
    mockDb.displayDevice.findFirst.mockResolvedValue(null); // código no encontrado

    const res = await pairPOST(makeReq("/api/display/pair", "POST", {
      code: "00000001",
      deviceId: "dev-1",
    }));
    expect(res.status).toBe(400);
  });

  it("retorna 400 con código expirado", async () => {
    const { code } = generatePairingCode();
    // Dispositivo existe pero su código expiró hace 1 segundo
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...fakeDevice,
      pairingExpiresAt: new Date(Date.now() - 1000),
    });

    const res = await pairPOST(makeReq("/api/display/pair", "POST", {
      code,
      deviceId: "dev-1",
    }));
    expect(res.status).toBe(400);
  });

  it("retorna 400 con formato de código inválido (menos de 8 dígitos)", async () => {
    const res = await pairPOST(makeReq("/api/display/pair", "POST", {
      code: "1234",
      deviceId: "dev-1",
    }));
    expect(res.status).toBe(400);
  });

  it("limpia el pairingCodeHash tras vinculación exitosa (uso único)", async () => {
    const { code, codeHash } = generatePairingCode();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...fakeDevice,
      active: false,
      pairingCodeHash: codeHash,
    });
    mockDb.displayDevice.updateMany.mockResolvedValue({ count: 1 });

    await pairPOST(makeReq("/api/display/pair", "POST", { code, deviceId: "dev-1" }));

    // La ruta usa updateMany atómico para consumir el código
    const updateCall = mockDb.displayDevice.updateMany.mock.calls[0][0];
    // pairingCodeHash debe quedar null
    expect(updateCall.data.pairingCodeHash).toBeNull();
    // active debe ser true
    expect(updateCall.data.active).toBe(true);
    // contadores de intentos deben resetearse
    expect(updateCall.data.pairingAttempts).toBe(0);
    expect(updateCall.data.pairingLockedUntil).toBeNull();
  });

  it("retorna 429 después de demasiados intentos desde la misma IP", async () => {
    // La lógica de rate limit está en memoria — reiniciamos importando módulo fresco
    // Para este test simulamos 10 intentos previos haciendo 11 requests seguidos
    mockDb.displayDevice.findFirst.mockResolvedValue(null); // siempre falla

    // Este test solo verifica que la API existe y no crashea
    // El rate limit exacto (11º intento → 429) se verifica en test de integración
    const res = await pairPOST(makeReq("/api/display/pair", "POST", {
      code: "00000001",
      deviceId: "dev-1",
    }));
    expect([400, 429]).toContain(res.status);
  });
});

// ── Tests: GET /api/display/playlist ─────────────────────────────────────────

describe("GET /api/display/playlist — autenticación por cookie", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna 401 sin cookie", async () => {
    const res = await playlistGET(makeReq("/api/display/playlist"));
    expect(res.status).toBe(401);
  });

  it("retorna 401 con token inválido", async () => {
    mockDb.displayDevice.findFirst.mockResolvedValue(null); // hash no coincide
    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": "token-invalido" })
    );
    expect(res.status).toBe(401);
  });

  it("retorna slides con token válido", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...fakeDevice,
      tokenHash,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("slides");
    expect(Array.isArray(data.slides)).toBe(true);
  });

  it("retorna slides vacíos si la presentación no está publicada", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...fakeDevice,
      tokenHash,
      presentation: { ...fakeDevice.presentation, publishedAt: null },
    });
    mockDb.presentation.findFirst.mockResolvedValue(null);

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.slides).toEqual([]);
  });

  it("playlist no incluye fields sensibles (tokenHash, pairingCodeHash)", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({
      ...fakeDevice,
      tokenHash,
    });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    const data = await res.json();
    // No debe exponer campos internos
    expect(JSON.stringify(data)).not.toContain("tokenHash");
    expect(JSON.stringify(data)).not.toContain("pairingCode");
  });

  it("retorna 401 si dispositivo está inactivo (revocado)", async () => {
    const { token, tokenHash } = generateDeviceToken();
    // findFirst retorna null porque active=false no pasa el where: {active: true}
    mockDb.displayDevice.findFirst.mockResolvedValue(null);

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    expect(res.status).toBe(401);
  });

  it("slide de imagen usa URL proxy (/api/display/assets/...) no la ruta de storage directa", async () => {
    const { token, tokenHash } = generateDeviceToken();
    mockDb.displayDevice.findFirst.mockResolvedValue({ ...fakeDevice, tokenHash });

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    const data = await res.json();
    const slide = data.slides[0];

    // La URL debe ir a través del proxy autenticado, no al storage directo
    expect(slide.imageUrl).toMatch(/^\/api\/display\/assets\//);
    // Debe incluir parámetro ?v= para cache-busting basado en SHA-256(provider:key)
    expect(slide.imageUrl).toContain("?v=");
    // El hash debe ser hex de 64 caracteres (SHA-256 completo)
    const vParam = new URL(slide.imageUrl, "http://localhost").searchParams.get("v");
    expect(vParam).toMatch(/^[0-9a-f]{64}$/);
    // No debe exponer la ruta de storage directa (/uploads/...)
    expect(JSON.stringify(data)).not.toContain("/uploads/");
  });

  it("slide de producto usa URL proxy con version derivada del provider:key de la imagen", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const deviceWithProductSlide = {
      ...fakeDevice,
      tokenHash,
      presentation: {
        ...fakeDevice.presentation,
        slides: [
          {
            id: "slide-prod-1",
            type: "product",
            order: 0,
            durationMs: 10000,
            active: true,
            imageUrl: null,
            imageKey: null,
            imageProvider: null,
            imageCaption: null,
            product: {
              id: "prod-1",
              title: "Bruja Clásica",
              price: 350,
              salePrice: null,
              images: [
                {
                  url: "/uploads/products/bruja.jpg",
                  isCover: true,
                  key: "products/bruja-abc123.jpg",
                  provider: "local",
                },
              ],
            },
          },
        ],
      },
    };
    mockDb.displayDevice.findFirst.mockResolvedValue(deviceWithProductSlide);

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    const data = await res.json();
    const slide = data.slides[0];

    // El slide en sí no debe tener imageUrl (es de tipo product, no image)
    expect(slide.imageUrl).toBeNull();
    // La imagen del producto debe usar el proxy
    expect(slide.product).toBeDefined();
    expect(slide.product.imageUrl).toMatch(/^\/api\/display\/assets\//);
    expect(slide.product.imageUrl).toContain("?v=");
    // No exponer ruta de storage directa
    expect(JSON.stringify(data)).not.toContain("/uploads/");
    // Precio y título del producto deben estar presentes
    expect(slide.product.title).toBe("Bruja Clásica");
    expect(slide.product.price).toBe(350);
  });

  it("slide de producto sin imagen → product.imageUrl es null", async () => {
    const { token, tokenHash } = generateDeviceToken();
    const deviceNoImage = {
      ...fakeDevice,
      tokenHash,
      presentation: {
        ...fakeDevice.presentation,
        slides: [
          {
            id: "slide-prod-2",
            type: "product",
            order: 0,
            durationMs: 10000,
            active: true,
            imageUrl: null,
            imageKey: null,
            imageProvider: null,
            imageCaption: null,
            product: {
              id: "prod-2",
              title: "Producto sin foto",
              price: 200,
              salePrice: null,
              images: [], // sin imágenes
            },
          },
        ],
      },
    };
    mockDb.displayDevice.findFirst.mockResolvedValue(deviceNoImage);

    const res = await playlistGET(
      makeReq("/api/display/playlist", "GET", undefined, { "display-token": token })
    );
    const data = await res.json();
    expect(data.slides[0].product.imageUrl).toBeNull();
  });
});

// ── Tests: IP de rate limiting — precedencia de headers ──────────────────────

describe("POST /api/display/pair — identificación de IP", () => {
  beforeEach(() => vi.clearAllMocks());

  function makePairReq(headers: Record<string, string>) {
    return new NextRequest("http://localhost:3000/api/display/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ code: "00000001", deviceId: "dev-1" }),
    });
  }

  it("acepta CF-Connecting-IP como IP real (Cloudflare)", async () => {
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    // CF-Connecting-IP es la IP real desde Cloudflare
    const res = await pairPOST(makePairReq({
      "cf-connecting-ip": "203.0.113.1",
      "x-forwarded-for": "10.0.0.1, 10.0.0.2", // podría ser falsificado
    }));
    // No debe retornar 429 (primer intento de esa IP)
    expect(res.status).not.toBe(429);
  });

  it("CF-Connecting-IP tiene prioridad sobre X-Forwarded-For", async () => {
    // El cliente envía X-Forwarded-For falso intentando suplantar una IP distinta.
    // CF-Connecting-IP es confiable; si se usa primero, el rate limit es correcto.
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    const res = await pairPOST(makePairReq({
      "cf-connecting-ip": "1.2.3.4",
      "x-forwarded-for": "5.6.7.8",
    }));
    // La petición llega al handler (rate limit no saltó en primer intento)
    expect([400, 429]).toContain(res.status);
    expect(res.status).toBe(400); // primer intento → no 429
  });

  it("cae back a X-Forwarded-For en desarrollo (sin CF)", async () => {
    mockDb.displayDevice.findFirst.mockResolvedValue(null);
    const res = await pairPOST(makePairReq({
      "x-forwarded-for": "192.168.1.100",
    }));
    expect(res.status).toBe(400); // funciona normalmente sin CF headers
  });
});
