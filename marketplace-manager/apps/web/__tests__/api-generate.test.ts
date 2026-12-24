import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";
vi.mock("@/lib/api-auth", () => mockApiAuth);

// Mock Anthropic para que siempre use el fallback
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: vi.fn().mockResolvedValue({
        content: [{ type: "text", text: '{"title":"T","description":"D","variation1":{"title":"V1T","description":"V1D"},"variation2":{"title":"V2T","description":"V2D"}}' }],
      }),
    };
  },
}));

const { POST } = await import("../app/api/generate/route");

// Helper: cuenta palabras de una cadena
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

// Helper: construye un request de generación
function makeReq(overrides: Partial<{
  title: string; category: string; condition: "new" | "used"; price: number; description: string; sizes: string;
}> = {}) {
  return new NextRequest("http://localhost:3000/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId: "p1",
      title: "Disfraz de Bruja",
      category: "Disfraces",
      condition: "new",
      price: 250,
      description: "Para Halloween",
      sizes: "S, M, L",
      ...overrides,
    }),
  });
}

describe("POST /api/generate (fallback sin API key)", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await POST(makeReq());
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });

  it("retorna texto generado con fallback cuando no hay API key", async () => {
    // Sin ANTHROPIC_API_KEY en el env → usa fallback
    delete process.env.ANTHROPIC_API_KEY;

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data).toHaveProperty("title");
    expect(data).toHaveProperty("description");
    expect(data).toHaveProperty("variation1");
    expect(data).toHaveProperty("variation2");
    expect(data.title).toContain("Disfraz de Bruja");
  });

  it("retorna 400 con body inválido", async () => {
    const req = new NextRequest("http://localhost:3000/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Solo título sin productId" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("fallback incluye el precio en la descripción", async () => {
    const res = await POST(makeReq({ title: "Catrina", price: 450, description: "", sizes: "" }));
    const data = await res.json();
    expect(data.description).toContain("450");
  });

  it("fallback identifica los productos usados", async () => {
    const res = await POST(makeReq({ condition: "used" }));
    const data = await res.json();
    expect(data.description).toContain("Condición: Usado");
  });
});

describe("POST /api/generate — calidad del fallback", () => {
  it("descripción principal tiene al menos 80 palabras (cuerpo comercial extenso)", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(makeReq());
    const { description } = await res.json();
    expect(wordCount(description)).toBeGreaterThanOrEqual(80);
  });

  it("fallback incluye las tallas cuando se proporcionan", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(makeReq({ sizes: "S, M, L, XL" }));
    const { description } = await res.json();
    expect(description).toContain("S, M, L, XL");
  });

  it("fallback no menciona tallas cuando el campo está vacío", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(makeReq({ sizes: "" }));
    const { description } = await res.json();
    expect(description).not.toMatch(/tallas:/i);
  });

  it("variation1 y variation2 tienen descripciones distintas entre sí", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(makeReq());
    const { variation1, variation2 } = await res.json();
    expect(variation1.description).not.toBe(variation2.description);
  });

  it("título del fallback no excede 100 caracteres", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(makeReq({ title: "Disfraz muy largo con muchas palabras extras para probar el límite del título generado" }));
    const { title } = await res.json();
    expect(title.length).toBeLessThanOrEqual(100);
  });
});
