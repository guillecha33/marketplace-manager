import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDb = {
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
};

vi.mock("@/lib/db", () => ({ db: mockDb }));

const { checkPairingIpRateLimit } = await import("../lib/mobile-pair-rate-limit");

describe("checkPairingIpRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.$executeRaw.mockResolvedValue(0);
    mockDb.$queryRaw.mockResolvedValue([{ attempts: 1 }]);
  });

  it("permite diez intentos y bloquea el undécimo usando el contador atómico de DB", async () => {
    let attempts = 0;
    mockDb.$queryRaw.mockImplementation(async () => [{ attempts: ++attempts }]);

    const results = [];
    for (let i = 0; i < 11; i++) {
      results.push(await checkPairingIpRateLimit("192.0.2.44"));
    }

    expect(results.slice(0, 10).every(Boolean)).toBe(true);
    expect(results[10]).toBe(false);
    expect(mockDb.$queryRaw).toHaveBeenCalledTimes(11);
  });

  it("persiste un hash del IP, no el IP original", async () => {
    await checkPairingIpRateLimit("203.0.113.50");

    const parameters = mockDb.$queryRaw.mock.calls[0].slice(1);
    expect(parameters).toContainEqual(expect.stringMatching(/^[a-f0-9]{64}$/));
    expect(parameters).not.toContain("203.0.113.50");
  });

  it("mantiene el fallback en memoria si la migración o la BD no está disponible", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockDb.$executeRaw.mockRejectedValue(new Error("table missing"));
    mockDb.$queryRaw.mockRejectedValue(new Error("table missing"));

    const results = [];
    for (let i = 0; i < 11; i++) {
      results.push(await checkPairingIpRateLimit("198.51.100.77"));
    }

    expect(results.slice(0, 10).every(Boolean)).toBe(true);
    expect(results[10]).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
