import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";
vi.mock("@/lib/api-auth", () => mockApiAuth);

const mockDb = {
  group: {
    findMany: vi.fn(),
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { GET, POST } = await import("../app/api/groups/route");

describe("GET /api/groups", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("retorna lista de grupos activos", async () => {
    mockDb.group.findMany.mockResolvedValue([
      { id: "g1", name: "Mazatlán Disfraces", fbUrl: "https://www.facebook.com/groups/mazatlan", city: "Mazatlán", categories: "", rules: "" },
    ]);

    const req = new NextRequest("http://localhost:3000/api/groups");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toHaveLength(1);
    expect(data[0].name).toBe("Mazatlán Disfraces");
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost:3000/api/groups");
    const res = await GET(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });
});

describe("POST /api/groups", () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuthenticatedSession(); });

  it("crea grupo con datos válidos", async () => {
    const created = {
      id: "g-new",
      name: "Disfraces Sinaloa",
      fbUrl: "https://www.facebook.com/groups/sinaloa",
      city: "Culiacán",
    };
    mockDb.group.create.mockResolvedValue(created);

    const req = new NextRequest("http://localhost:3000/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Disfraces Sinaloa",
        fbUrl: "https://www.facebook.com/groups/sinaloa",
        city: "Culiacán",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.name).toBe("Disfraces Sinaloa");
  });

  it("retorna 400 sin nombre", async () => {
    const req = new NextRequest("http://localhost:3000/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fbUrl: "https://www.facebook.com/groups/test" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("retorna 400 sin fbUrl", async () => {
    const req = new NextRequest("http://localhost:3000/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost:3000/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", fbUrl: "https://www.facebook.com/groups/test" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    mockAuthenticatedSession();
  });
});
