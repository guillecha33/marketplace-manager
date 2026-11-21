import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth } from "./helpers/mock-auth";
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

describe("POST /api/generate (fallback sin API key)", () => {
  it("retorna texto generado con fallback cuando no hay API key", async () => {
    // Sin ANTHROPIC_API_KEY en el env → usa fallback
    delete process.env.ANTHROPIC_API_KEY;

    const req = new NextRequest("http://localhost:3000/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: "p1",
        title: "Disfraz de Bruja",
        category: "Disfraces",
        price: 250,
        description: "Para Halloween",
        sizes: "S, M, L",
      }),
    });

    const res = await POST(req);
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
    const req = new NextRequest("http://localhost:3000/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: "p1",
        title: "Catrina",
        category: "Disfraces",
        price: 450,
        description: "",
        sizes: "",
      }),
    });

    const res = await POST(req);
    const data = await res.json();
    expect(data.description).toContain("450");
  });
});
