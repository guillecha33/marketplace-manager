/**
 * Tests para las rutas API del showcase (slides).
 *
 * Cubre:
 * - GET /api/showcase/slides  → listar slides
 * - POST /api/showcase/slides → crear slide (product e image)
 * - PUT  /api/showcase/slides/[id] → actualizar
 * - DELETE /api/showcase/slides/[id] → eliminar (con cleanup para imágenes)
 * - PUT  /api/showcase/slides/reorder → reordenar
 * - GET/POST/DELETE /api/showcase/publish → estado de publicación
 * - Permisos: 401 sin sesión
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth, mockUnauthenticated, mockAuthenticatedSession } from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

// ── Mocks de BD ───────────────────────────────────────────────────────────────

const mockPresentation = { id: "pres-1", name: "Mi televisión", publishedAt: null };
const mockSlide = {
  id: "slide-1",
  presentationId: "pres-1",
  type: "image",
  order: 0,
  durationMs: 10000,
  active: true,
  imageUrl: "/uploads/tv/foto.jpg",
  imageKey: "tv/foto.jpg",
  imageProvider: "local",
  imageCaption: null,
  product: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockDb = {
  presentation: {
    findFirst: vi.fn().mockResolvedValue(mockPresentation),
    create: vi.fn().mockResolvedValue(mockPresentation),
    findUnique: vi.fn().mockResolvedValue(mockPresentation),
    update: vi.fn().mockResolvedValue({ ...mockPresentation, publishedAt: new Date() }),
  },
  slide: {
    findMany: vi.fn().mockResolvedValue([mockSlide]),
    findUnique: vi.fn().mockResolvedValue(mockSlide),
    create: vi.fn().mockResolvedValue(mockSlide),
    update: vi.fn().mockResolvedValue(mockSlide),
    delete: vi.fn().mockResolvedValue(mockSlide),
    aggregate: vi.fn().mockResolvedValue({ _max: { order: -1 } }),
  },
  pendingStorageCleanup: {
    create: vi.fn().mockResolvedValue({}),
  },
  $transaction: vi.fn().mockImplementation(async (ops: unknown[]) => {
    if (Array.isArray(ops)) return Promise.all(ops);
    return ops;
  }),
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

// ── Importar rutas después de los mocks ───────────────────────────────────────

const { GET: slidesGET, POST: slidesPOST } = await import(
  "../app/api/showcase/slides/route"
);
const { PUT: slidePUT, DELETE: slideDELETE } = await import(
  "../app/api/showcase/slides/[slideId]/route"
);
const { PUT: reorderPUT } = await import(
  "../app/api/showcase/slides/reorder/route"
);
const { GET: publishGET, POST: publishPOST, DELETE: publishDELETE } = await import(
  "../app/api/showcase/publish/route"
);

function makeReq(url: string, method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("GET /api/showcase/slides — autenticación", () => {
  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await slidesGET(makeReq("/api/showcase/slides"));
    expect(res.status).toBe(401);
  });

  it("retorna slides con sesión", async () => {
    mockAuthenticatedSession();
    const res = await slidesGET(makeReq("/api/showcase/slides"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("slides");
    expect(Array.isArray(data.slides)).toBe(true);
  });
});

describe("POST /api/showcase/slides — crear slide", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.presentation.findFirst.mockResolvedValue(mockPresentation);
    mockDb.slide.aggregate.mockResolvedValue({ _max: { order: -1 } });
    mockDb.slide.create.mockResolvedValue(mockSlide);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await slidesPOST(makeReq("/api/showcase/slides", "POST", {
      type: "image",
      imageUrl: "http://x.com/a.jpg",
      imageKey: "tv/a.jpg",
      imageProvider: "local",
    }));
    expect(res.status).toBe(401);
  });

  it("crea slide de imagen con datos válidos", async () => {
    mockAuthenticatedSession();
    const res = await slidesPOST(makeReq("/api/showcase/slides", "POST", {
      type: "image",
      imageUrl: "http://localhost/uploads/tv/a.jpg",
      imageKey: "tv/a.jpg",
      imageProvider: "local",
      durationMs: 8000,
    }));
    expect(res.status).toBe(201);
    expect(mockDb.slide.create).toHaveBeenCalledOnce();
  });

  it("crea slide de producto con productId válido", async () => {
    mockAuthenticatedSession();
    mockDb.slide.create.mockResolvedValue({
      ...mockSlide,
      type: "product",
      productId: "prod-1",
      product: { id: "prod-1", title: "Disfraz", price: 350, salePrice: null, images: [] },
    });
    const res = await slidesPOST(makeReq("/api/showcase/slides", "POST", {
      type: "product",
      productId: "prod-1",
    }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.type).toBe("product");
  });

  it("retorna 400 con body inválido", async () => {
    mockAuthenticatedSession();
    const res = await slidesPOST(makeReq("/api/showcase/slides", "POST", {
      type: "desconocido",
    }));
    expect(res.status).toBe(400);
  });

  it("retorna 400 para slide de imagen sin imageUrl", async () => {
    mockAuthenticatedSession();
    const res = await slidesPOST(makeReq("/api/showcase/slides", "POST", {
      type: "image",
      imageKey: "tv/a.jpg",
      imageProvider: "local",
      // imageUrl faltante
    }));
    expect(res.status).toBe(400);
  });

  it("acepta imageUrl con ruta relativa /uploads/tv/... (storage local sin UPLOAD_BASE_URL)", async () => {
    // Regresión: z.string().url() rechazaba URLs relativas del driver local.
    // Fix: cambiar a z.string().min(1) para aceptar también rutas relativas.
    mockAuthenticatedSession();
    const res = await slidesPOST(makeReq("/api/showcase/slides", "POST", {
      type: "image",
      imageUrl: "/uploads/tv/foto-0.jpg",
      imageKey: "tv/foto-0.jpg",
      imageProvider: "local",
    }));
    expect(res.status).toBe(201);
  });
});

describe("PUT /api/showcase/slides/[slideId] — actualizar", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.slide.findUnique.mockResolvedValue(mockSlide);
    mockDb.slide.update.mockResolvedValue({ ...mockSlide, active: false });
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await slidePUT(
      makeReq("/api/showcase/slides/slide-1", "PUT", { active: false }),
      { params: Promise.resolve({ slideId: "slide-1" }) }
    );
    expect(res.status).toBe(401);
  });

  it("actualiza active correctamente", async () => {
    mockAuthenticatedSession();
    const res = await slidePUT(
      makeReq("/api/showcase/slides/slide-1", "PUT", { active: false }),
      { params: Promise.resolve({ slideId: "slide-1" }) }
    );
    expect(res.status).toBe(200);
    expect(mockDb.slide.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ active: false }) })
    );
  });

  it("retorna 404 si el slide no existe", async () => {
    mockAuthenticatedSession();
    mockDb.slide.findUnique.mockResolvedValue(null);
    const res = await slidePUT(
      makeReq("/api/showcase/slides/no-existe", "PUT", { active: false }),
      { params: Promise.resolve({ slideId: "no-existe" }) }
    );
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/showcase/slides/[slideId] — eliminar", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.slide.findUnique.mockResolvedValue(mockSlide);
    mockDb.$transaction.mockResolvedValue([{}, mockSlide]);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await slideDELETE(
      makeReq("/api/showcase/slides/slide-1", "DELETE"),
      { params: Promise.resolve({ slideId: "slide-1" }) }
    );
    expect(res.status).toBe(401);
  });

  it("crea tarea de limpieza al eliminar slide de imagen con imageKey", async () => {
    mockAuthenticatedSession();
    const res = await slideDELETE(
      makeReq("/api/showcase/slides/slide-1", "DELETE"),
      { params: Promise.resolve({ slideId: "slide-1" }) }
    );
    expect(res.status).toBe(200);
    // La transacción debe incluir pendingStorageCleanup.create + slide.delete
    expect(mockDb.$transaction).toHaveBeenCalledOnce();
    const txOps = mockDb.$transaction.mock.calls[0][0];
    expect(txOps).toHaveLength(2);
  });

  it("elimina directamente slide de producto (sin limpieza de storage)", async () => {
    mockAuthenticatedSession();
    mockDb.slide.findUnique.mockResolvedValue({
      ...mockSlide,
      type: "product",
      imageKey: null,
    });
    mockDb.slide.delete.mockResolvedValue({});
    const res = await slideDELETE(
      makeReq("/api/showcase/slides/slide-1", "DELETE"),
      { params: Promise.resolve({ slideId: "slide-1" }) }
    );
    expect(res.status).toBe(200);
    // Sin transacción — eliminación directa
    expect(mockDb.slide.delete).toHaveBeenCalledOnce();
  });

  it("retorna 404 si no existe", async () => {
    mockAuthenticatedSession();
    mockDb.slide.findUnique.mockResolvedValue(null);
    const res = await slideDELETE(
      makeReq("/api/showcase/slides/no-existe", "DELETE"),
      { params: Promise.resolve({ slideId: "no-existe" }) }
    );
    expect(res.status).toBe(404);
  });
});

describe("PUT /api/showcase/slides/reorder", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.slide.update.mockResolvedValue(mockSlide);
  });

  it("reordena correctamente", async () => {
    const res = await reorderPUT(makeReq("/api/showcase/slides/reorder", "PUT", {
      moves: [
        { slideId: "s1", order: 0 },
        { slideId: "s2", order: 1 },
      ],
    }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.updated).toBe(2);
  });

  it("retorna 400 con body inválido", async () => {
    const res = await reorderPUT(makeReq("/api/showcase/slides/reorder", "PUT", {
      moves: [{ order: 0 }], // falta slideId
    }));
    expect(res.status).toBe(400);
  });
});

describe("GET/POST/DELETE /api/showcase/publish", () => {
  beforeEach(() => {
    mockAuthenticatedSession();
    vi.clearAllMocks();
    mockDb.presentation.findFirst.mockResolvedValue(mockPresentation);
    mockDb.presentation.update.mockResolvedValue({
      ...mockPresentation,
      publishedAt: new Date("2026-01-01"),
    });
  });

  it("GET retorna estado de publicación", async () => {
    const res = await publishGET(makeReq("/api/showcase/publish"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveProperty("publishedAt");
  });

  it("POST publica la presentación", async () => {
    const res = await publishPOST(makeReq("/api/showcase/publish", "POST"));
    expect(res.status).toBe(200);
    expect(mockDb.presentation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ publishedAt: expect.any(Date) }),
      })
    );
  });

  it("DELETE despublica la presentación", async () => {
    mockDb.presentation.update.mockResolvedValue({
      ...mockPresentation,
      publishedAt: null,
    });
    const res = await publishDELETE(makeReq("/api/showcase/publish", "DELETE"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.publishedAt).toBeNull();
  });
});
