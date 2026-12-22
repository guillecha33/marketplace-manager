/**
 * Tests de GET /api/mobile/images/[id]
 * Proxy autenticado de imágenes para dispositivos móviles.
 * Sirve imágenes locales directamente y redirige las de Spaces.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ─── Mock de autenticación móvil ──────────────────────────────────────────────
const mockAuthenticateMobileDevice = vi.fn();
vi.mock("@/lib/mobile-api-auth", () => ({
  authenticateMobileDevice: mockAuthenticateMobileDevice,
}));

// ─── Mock de Prisma ───────────────────────────────────────────────────────────
const mockDb = {
  productImage: { findFirst: vi.fn() },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

// ─── Mock de storage driver ───────────────────────────────────────────────────
const mockRead = vi.fn();
const mockGetDriverForProvider = vi.fn(() => ({ read: mockRead }));
vi.mock("@/lib/storage", () => ({
  getDriverForProvider: mockGetDriverForProvider,
}));

// ─── Importar después de mocks ────────────────────────────────────────────────
const { GET } = await import("../app/api/mobile/images/[id]/route");

const fakeDevice = { id: "device-1", lastSeenAt: null };

function makeRequest(id: string) {
  return new NextRequest(`http://localhost/api/mobile/images/${id}`, {
    headers: { Authorization: "Bearer token-valido" },
  });
}

describe("GET /api/mobile/images/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateMobileDevice.mockResolvedValue(fakeDevice);
  });

  it("sin token → 401", async () => {
    mockAuthenticateMobileDevice.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/mobile/images/img-1");
    const res = await GET(req, { params: Promise.resolve({ id: "img-1" }) });
    expect(res.status).toBe(401);
  });

  it("imagen no encontrada → 404", async () => {
    mockDb.productImage.findFirst.mockResolvedValue(null);
    const res = await GET(makeRequest("img-no-existe"), {
      params: Promise.resolve({ id: "img-no-existe" }),
    });
    expect(res.status).toBe(404);
  });

  it("imagen sin key → 404", async () => {
    mockDb.productImage.findFirst.mockResolvedValue({ key: null, provider: "local", url: null });
    const res = await GET(makeRequest("img-sin-key"), {
      params: Promise.resolve({ id: "img-sin-key" }),
    });
    expect(res.status).toBe(404);
  });

  it("provider=spaces → redirect a la URL pública", async () => {
    mockDb.productImage.findFirst.mockResolvedValue({
      key: "products/foto.jpg",
      provider: "spaces",
      url: "https://cdn.example.com/foto.jpg",
    });
    const res = await GET(makeRequest("img-spaces"), {
      params: Promise.resolve({ id: "img-spaces" }),
    });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://cdn.example.com/foto.jpg");
  });

  it("provider=local → sirve buffer con Content-Type correcto (jpg)", async () => {
    mockDb.productImage.findFirst.mockResolvedValue({
      key: "products/foto.jpg",
      provider: "local",
      url: null,
    });
    const fakeBuffer = Buffer.from([0xff, 0xd8, 0xff]);
    mockRead.mockResolvedValue(fakeBuffer);

    const res = await GET(makeRequest("img-local"), {
      params: Promise.resolve({ id: "img-local" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("provider=local → sirve .png con Content-Type image/png", async () => {
    mockDb.productImage.findFirst.mockResolvedValue({
      key: "products/foto.png",
      provider: "local",
      url: null,
    });
    mockRead.mockResolvedValue(Buffer.from([0x89, 0x50, 0x4e]));

    const res = await GET(makeRequest("img-png"), {
      params: Promise.resolve({ id: "img-png" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
  });

  it("extensión no permitida (.gif) → 404", async () => {
    mockDb.productImage.findFirst.mockResolvedValue({
      key: "products/animacion.gif",
      provider: "local",
      url: null,
    });
    mockRead.mockResolvedValue(Buffer.from([0x47, 0x49, 0x46]));

    const res = await GET(makeRequest("img-gif"), {
      params: Promise.resolve({ id: "img-gif" }),
    });
    expect(res.status).toBe(404);
  });

  it("driver.read lanza error → 404", async () => {
    mockDb.productImage.findFirst.mockResolvedValue({
      key: "products/roto.jpg",
      provider: "local",
      url: null,
    });
    mockRead.mockRejectedValue(new Error("ENOENT: no such file"));

    const res = await GET(makeRequest("img-roto"), {
      params: Promise.resolve({ id: "img-roto" }),
    });
    expect(res.status).toBe(404);
  });
});
