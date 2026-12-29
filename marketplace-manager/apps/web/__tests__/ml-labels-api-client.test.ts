/**
 * Tests para lib/ml-labels/ml-api-client.ts — cliente HTTP de Mercado Libre.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Setup env vars antes de importar
const TEST_APP_ID = "12345";
const TEST_APP_SECRET = "secret-test";
const TEST_REDIRECT_URI = "https://manager.disfracesmary.com/api/ml-labels/callback";

const originalFetch = globalThis.fetch;

describe("ml-labels/ml-api-client", () => {
  beforeEach(() => {
    process.env.ML_APP_ID = TEST_APP_ID;
    process.env.ML_APP_SECRET = TEST_APP_SECRET;
    process.env.ML_REDIRECT_URI = TEST_REDIRECT_URI;
    vi.resetModules();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.ML_APP_ID;
    delete process.env.ML_APP_SECRET;
    delete process.env.ML_REDIRECT_URI;
  });

  // ─── buildAuthUrl ────────────────────────────────────────────────────────

  describe("buildAuthUrl", () => {
    it("genera URL de autorización correcta", async () => {
      const { buildAuthUrl } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const url = buildAuthUrl("test-state-123");
      expect(url).toContain("auth.mercadolibre.com.mx/authorization");
      expect(url).toContain(`client_id=${TEST_APP_ID}`);
      expect(url).toContain("response_type=code");
      expect(url).toContain("state=test-state-123");
      expect(url).toContain(encodeURIComponent(TEST_REDIRECT_URI));
    });
  });

  // ─── exchangeCodeForTokens ───────────────────────────────────────────────

  describe("exchangeCodeForTokens", () => {
    it("intercambia código por tokens exitosamente", async () => {
      const mockResponse = {
        access_token: "APP_USR-token",
        token_type: "Bearer",
        expires_in: 21600,
        scope: "read write offline_access",
        user_id: 123456,
        refresh_token: "TG-refresh",
      };
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockResponse),
        headers: new Headers(),
      });

      const { exchangeCodeForTokens } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const result = await exchangeCodeForTokens("test-code");
      expect(result.access_token).toBe("APP_USR-token");
      expect(result.user_id).toBe(123456);
      expect(result.refresh_token).toBe("TG-refresh");

      // Verificar que se llamó con los params correctos
      const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock
        .calls[0];
      expect(fetchCall[0]).toContain("oauth/token");
      const body = fetchCall[1].body as string;
      expect(body).toContain("grant_type=authorization_code");
      expect(body).toContain(`code=test-code`);
    });

    it("lanza error si ML responde con error", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: () => Promise.resolve({ error: "invalid_grant" }),
        headers: new Headers(),
      });

      const { exchangeCodeForTokens } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      await expect(exchangeCodeForTokens("bad-code")).rejects.toThrow(
        "OAuth token exchange failed"
      );
    });
  });

  // ─── refreshTokens ──────────────────────────────────────────────────────

  describe("refreshTokens", () => {
    it("renueva tokens exitosamente", async () => {
      const mockResponse = {
        access_token: "APP_USR-new-token",
        token_type: "Bearer",
        expires_in: 21600,
        scope: "read write offline_access",
        user_id: 123456,
        refresh_token: "TG-new-refresh",
      };
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockResponse),
        headers: new Headers(),
      });

      const { refreshTokens } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const result = await refreshTokens("TG-old-refresh");
      expect(result.access_token).toBe("APP_USR-new-token");
      expect(result.refresh_token).toBe("TG-new-refresh"); // Token rotado

      const body = (globalThis.fetch as ReturnType<typeof vi.fn>).mock
        .calls[0][1].body as string;
      expect(body).toContain("grant_type=refresh_token");
      expect(body).toContain("refresh_token=TG-old-refresh");
    });
  });

  // ─── searchOrders ────────────────────────────────────────────────────────

  describe("searchOrders", () => {
    it("busca órdenes con filtros", async () => {
      const mockResult = {
        results: [{ id: 1234, status: "confirmed" }],
        paging: { total: 1, offset: 0, limit: 50 },
      };
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(mockResult),
        headers: new Headers(),
      });

      const { searchOrders } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const result = await searchOrders("access-token", 123456, {
        dateFrom: "2026-12-27T00:00:00.000-06:00",
        dateTo: "2026-12-27T23:59:59.000-06:00",
      });

      expect(result.results).toHaveLength(1);
      const url = (globalThis.fetch as ReturnType<typeof vi.fn>).mock
        .calls[0][0] as string;
      expect(url).toContain("seller=123456");
      expect(url).toContain("order.date_created.from=");
    });
  });

  // ─── getShipment ─────────────────────────────────────────────────────────

  describe("getShipment", () => {
    it("obtiene detalles de envío con header x-format-new", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({ id: 40123456, status: "shipped" }),
        headers: new Headers(),
      });

      const { getShipment } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const result = await getShipment("token", 40123456);
      expect(result.status).toBe("shipped");

      const headers = (globalThis.fetch as ReturnType<typeof vi.fn>).mock
        .calls[0][1].headers;
      expect(headers["x-format-new"]).toBe("true");
    });
  });

  // ─── downloadLabel ───────────────────────────────────────────────────────

  describe("downloadLabel", () => {
    it("descarga etiqueta PDF", async () => {
      const pdfBuffer = Buffer.from("%PDF-1.4 fake pdf content");
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        arrayBuffer: () => Promise.resolve(pdfBuffer.buffer),
        headers: new Headers(),
      });

      const { downloadLabel } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const result = await downloadLabel("token", [40123456]);
      expect(Buffer.isBuffer(result)).toBe(true);

      const url = (globalThis.fetch as ReturnType<typeof vi.fn>).mock
        .calls[0][0] as string;
      expect(url).toContain("shipment_labels");
      expect(url).toContain("shipment_ids=40123456");
      expect(url).toContain("response_type=pdf");
    });

    it("lanza error si descarga falla", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        headers: new Headers(),
        text: () => Promise.resolve('{"message":"not found"}'),
      });

      const { downloadLabel } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      await expect(downloadLabel("token", [999])).rejects.toThrow(
        "Failed to download label"
      );
    });
  });

  // ─── isPdfValid ──────────────────────────────────────────────────────────

  describe("isPdfValid", () => {
    it("detecta PDF válido", async () => {
      const { isPdfValid } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      expect(isPdfValid(Buffer.from("%PDF-1.4 content"))).toBe(true);
    });

    it("rechaza buffer no-PDF", async () => {
      const { isPdfValid } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      expect(isPdfValid(Buffer.from("<html>not a pdf</html>"))).toBe(false);
    });

    it("rechaza buffer vacío", async () => {
      const { isPdfValid } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      expect(isPdfValid(Buffer.alloc(0))).toBe(false);
    });

    it("rechaza buffer muy corto", async () => {
      const { isPdfValid } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      expect(isPdfValid(Buffer.from("%PD"))).toBe(false);
    });
  });

  // ─── Rate limiting ───────────────────────────────────────────────────────

  describe("rate limiting", () => {
    it("reintenta con backoff al recibir 429", async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({
            status: 429,
            ok: false,
            headers: new Headers({ "retry-after": "1" }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ id: 123, nickname: "test" }),
          headers: new Headers(),
        });
      });

      const { getAuthenticatedUser } = await import(
        "../lib/ml-labels/ml-api-client"
      );
      const result = await getAuthenticatedUser("token");
      expect(result.nickname).toBe("test");
      expect(callCount).toBe(2); // Primera intento 429, segundo exitoso
    }, 10000);
  });
});
