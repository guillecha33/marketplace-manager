/**
 * Tests para ML Labels OAuth: auth/[slot], callback, accounts, disconnect, reconnect.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  mockApiAuth,
  mockAuthenticatedSession,
  mockUnauthenticated,
} from "./helpers/mock-auth";

vi.mock("@/lib/api-auth", () => mockApiAuth);

const mockDb = {
  mlOAuthState: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  mercadoLibreAccount: {
    upsert: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

vi.mock("@/lib/ml-labels/crypto", () => ({
  encryptToken: vi.fn((t: string) => `encrypted_${t}`),
  decryptToken: vi.fn((t: string) => t.replace("encrypted_", "")),
}));

const mockExchangeCodeForTokens = vi.fn();
const mockGetAuthenticatedUser = vi.fn();
const mockBuildAuthUrl = vi.fn((_state: string) => "https://auth.mercadolibre.com.mx/authorization?test");
vi.mock("@/lib/ml-labels/ml-api-client", () => ({
  exchangeCodeForTokens: (code: string) => mockExchangeCodeForTokens(code),
  getAuthenticatedUser: (token: string) => mockGetAuthenticatedUser(token),
  buildAuthUrl: (state: string) => mockBuildAuthUrl(state),
}));

// Import after mocks
const { GET: accountsGET } = await import("../app/api/ml-labels/accounts/route");
const { POST: disconnectPOST } = await import("../app/api/ml-labels/accounts/[slot]/disconnect/route");
const { POST: reconnectPOST } = await import("../app/api/ml-labels/accounts/[slot]/reconnect/route");
const { GET: callbackGET } = await import("../app/api/ml-labels/callback/route");

const makeCtx = (slot: string) => ({ params: Promise.resolve({ slot }) });

// ─── GET /api/ml-labels/accounts ───────────────────────────────────────────

describe("GET /api/ml-labels/accounts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const res = await accountsGET();
    expect(res.status).toBe(401);
  });

  it("CATALOG_MANAGER tiene acceso", async () => {
    mockAuthenticatedSession("CATALOG_MANAGER");
    mockDb.mercadoLibreAccount.findMany.mockResolvedValue([]);
    const res = await accountsGET();
    expect(res.status).toBe(200);
  });

  it("retorna 4 slots con defaults si no hay cuentas", async () => {
    mockDb.mercadoLibreAccount.findMany.mockResolvedValue([]);
    const res = await accountsGET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(4);
    expect(data[0].slot).toBe(1);
    expect(data[0].name).toBe("ML 1 (Opera)");
    expect(data[0].status).toBe("disconnected");
    expect(data[3].slot).toBe(4);
    expect(data[3].browserRef).toBe("Chrome");
  });

  it("retorna cuentas existentes con mlUserId serializado", async () => {
    mockDb.mercadoLibreAccount.findMany.mockResolvedValue([
      {
        id: "acc1",
        slot: 1,
        name: "ML 1 (Opera)",
        browserRef: "Opera",
        mlUserId: BigInt(123456789),
        mlNickname: "VENDEDOR1",
        mlSiteId: "MLM",
        status: "connected",
        lastError: null,
        lastErrorAt: null,
        lastSyncAt: null,
        tokenExpiresAt: new Date("2027-01-01"),
        autoDownload: true,
        autoPrint: false,
        createdAt: new Date(),
        disconnectedAt: null,
      },
    ]);
    const res = await accountsGET();
    const data = await res.json();
    expect(data).toHaveLength(4); // 1 existente + 3 defaults
    expect(data[0].mlUserId).toBe("123456789"); // BigInt serializado
    expect(data[0].status).toBe("connected");
  });
});

// ─── POST disconnect ───────────────────────────────────────────────────────

describe("POST /api/ml-labels/accounts/[slot]/disconnect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("sin sesión → 401", async () => {
    mockUnauthenticated();
    const req = new NextRequest("http://localhost/api/ml-labels/accounts/1/disconnect", { method: "POST" });
    const res = await disconnectPOST(req, makeCtx("1"));
    expect(res.status).toBe(401);
  });

  it("slot inválido → 400", async () => {
    const req = new NextRequest("http://localhost/api/ml-labels/accounts/5/disconnect", { method: "POST" });
    const res = await disconnectPOST(req, makeCtx("5"));
    expect(res.status).toBe(400);
  });

  it("cuenta no existe → 404", async () => {
    mockDb.mercadoLibreAccount.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/ml-labels/accounts/1/disconnect", { method: "POST" });
    const res = await disconnectPOST(req, makeCtx("1"));
    expect(res.status).toBe(404);
  });

  it("desconecta limpiando tokens", async () => {
    mockDb.mercadoLibreAccount.findUnique.mockResolvedValue({ id: "acc1", slot: 1 });
    mockDb.mercadoLibreAccount.update.mockResolvedValue({});
    const req = new NextRequest("http://localhost/api/ml-labels/accounts/1/disconnect", { method: "POST" });
    const res = await disconnectPOST(req, makeCtx("1"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    // Verificar que se limpiaron tokens
    expect(mockDb.mercadoLibreAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accessTokenEnc: null,
          refreshTokenEnc: null,
          status: "disconnected",
        }),
      })
    );
  });
});

// ─── POST reconnect ────────────────────────────────────────────────────────

describe("POST /api/ml-labels/accounts/[slot]/reconnect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticatedSession();
  });

  it("retorna authUrl para el slot", async () => {
    mockDb.mlOAuthState.create.mockResolvedValue({});
    const req = new NextRequest("http://localhost/api/ml-labels/accounts/2/reconnect", { method: "POST" });
    const res = await reconnectPOST(req, makeCtx("2"));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.authUrl).toContain("auth.mercadolibre");
    expect(data.slot).toBe(2);
  });
});

// ─── GET callback ──────────────────────────────────────────────────────────

describe("GET /api/ml-labels/callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("error de ML → redirect con error", async () => {
    const req = new NextRequest("http://localhost/api/ml-labels/callback?error=access_denied");
    const res = await callbackGET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("error=oauth_denied");
  });

  it("sin code/state → redirect con error", async () => {
    const req = new NextRequest("http://localhost/api/ml-labels/callback");
    const res = await callbackGET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("error=missing_params");
  });

  it("state inválido → redirect con error", async () => {
    mockDb.mlOAuthState.findUnique.mockResolvedValue(null);
    const req = new NextRequest("http://localhost/api/ml-labels/callback?code=abc&state=bad");
    const res = await callbackGET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("error=invalid_state");
  });

  it("state expirado → redirect con error", async () => {
    mockDb.mlOAuthState.findUnique.mockResolvedValue({
      id: "s1",
      state: "valid",
      accountSlot: 1,
      expiresAt: new Date("2020-01-01"), // Expirado
      usedAt: null,
    });
    const req = new NextRequest("http://localhost/api/ml-labels/callback?code=abc&state=valid");
    const res = await callbackGET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("error=state_expired");
  });

  it("OAuth exitoso → redirect a accounts con connected", async () => {
    mockDb.mlOAuthState.findUnique.mockResolvedValue({
      id: "s1",
      state: "valid-state",
      accountSlot: 2,
      expiresAt: new Date(Date.now() + 600000),
      usedAt: null,
    });
    mockDb.mlOAuthState.update.mockResolvedValue({});
    mockExchangeCodeForTokens.mockResolvedValue({
      access_token: "APP_USR-token",
      refresh_token: "TG-refresh",
      expires_in: 21600,
      scope: "read write offline_access",
      user_id: 987654,
    });
    mockGetAuthenticatedUser.mockResolvedValue({
      id: 987654,
      nickname: "VENDEDOR_TEST",
      site_id: "MLM",
    });
    mockDb.mercadoLibreAccount.update.mockResolvedValue({});

    const req = new NextRequest("http://localhost/api/ml-labels/callback?code=abc123&state=valid-state");
    const res = await callbackGET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("connected=2");

    // Verificar que se guardaron tokens cifrados
    expect(mockDb.mercadoLibreAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { slot: 2 },
        data: expect.objectContaining({
          mlUserId: BigInt(987654),
          mlNickname: "VENDEDOR_TEST",
          status: "connected",
          accessTokenEnc: "encrypted_APP_USR-token",
          refreshTokenEnc: "encrypted_TG-refresh",
        }),
      })
    );
  });
});
