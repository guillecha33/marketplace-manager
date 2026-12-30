import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { mockApiAuth, mockAuthenticatedSession, mockUnauthenticated } from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const mockDb = {
  user: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  userAuditLog: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));
vi.mock("bcryptjs", () => ({
  hash: vi.fn().mockResolvedValue("$2a$12$hashed"),
  compare: vi.fn().mockResolvedValue(true),
}));

const { GET, POST } = await import("@/app/api/admin/users/route");

function makeRequest(url: string, options?: RequestInit) {
  return new NextRequest(`http://localhost${url}`, options as never);
}

describe("GET /api/admin/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
    mockDb.user.findMany.mockResolvedValue([]);
    mockDb.user.count.mockResolvedValue(0);
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await GET(makeRequest("/api/admin/users") as any);
    expect(res.status).toBe(401);
  });

  it("retorna 403 sin rol ADMIN", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const res = await GET(makeRequest("/api/admin/users") as any);
    expect(res.status).toBe(403);
  });

  it("retorna lista de usuarios con stats", async () => {
    const users = [{ id: "u1", email: "a@b.com", name: "Test", role: "ADMIN", status: "active", createdAt: new Date() }];
    mockDb.user.findMany.mockResolvedValue(users);
    mockDb.user.count
      .mockResolvedValueOnce(1) // total filtrado
      .mockResolvedValueOnce(1) // stats total
      .mockResolvedValueOnce(1) // active
      .mockResolvedValueOnce(0) // inactive
      .mockResolvedValueOnce(0) // blocked
      .mockResolvedValueOnce(1); // admins

    const res = await GET(makeRequest("/api/admin/users") as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.users).toHaveLength(1);
    expect(body.stats).toBeDefined();
    expect(body.stats.total).toBe(1);
  });
});

describe("POST /api/admin/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession("ADMIN");
    mockDb.user.findUnique.mockResolvedValue(null);
    mockDb.user.create.mockResolvedValue({ id: "new1", email: "new@test.com", name: "Nuevo", role: "CATALOG_MANAGER", status: "active", createdAt: new Date() });
    mockDb.userAuditLog.create.mockResolvedValue({});
  });

  it("retorna 401 sin sesión", async () => {
    mockUnauthenticated();
    const res = await POST(makeRequest("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "t@t.com", password: "12345678", role: "ADMIN" }),
    }) as any);
    expect(res.status).toBe(401);
  });

  it("retorna 403 sin rol ADMIN", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    const res = await POST(makeRequest("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "t@t.com", password: "12345678", role: "ADMIN" }),
    }) as any);
    expect(res.status).toBe(403);
  });

  it("crea usuario exitosamente", async () => {
    const res = await POST(makeRequest("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nuevo", email: "new@test.com", password: "12345678", role: "CATALOG_MANAGER" }),
    }) as any);
    expect(res.status).toBe(201);
    expect(mockDb.user.create).toHaveBeenCalled();
    expect(mockDb.userAuditLog.create).toHaveBeenCalled();
  });

  it("retorna 409 si email ya existe", async () => {
    mockDb.user.findUnique.mockResolvedValue({ id: "existing" });
    const res = await POST(makeRequest("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Dup", email: "dup@test.com", password: "12345678", role: "ADMIN" }),
    }) as any);
    expect(res.status).toBe(409);
  });

  it("retorna 400 con password corta", async () => {
    const res = await POST(makeRequest("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "t@t.com", password: "123", role: "ADMIN" }),
    }) as any);
    expect(res.status).toBe(400);
  });

  it("retorna 400 con email inválido", async () => {
    const res = await POST(makeRequest("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "not-email", password: "12345678", role: "ADMIN" }),
    }) as any);
    expect(res.status).toBe(400);
  });
});
