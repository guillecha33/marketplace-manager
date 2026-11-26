import { describe, it, expect, vi } from "vitest";

// Mock de next-auth y auth.config para evitar que el middleware intente
// cargar dependencias de Next.js Edge Runtime en el entorno de test.
vi.mock("next-auth", () => ({
  default: () => ({ auth: vi.fn() }),
}));
vi.mock("@/lib/auth.config", () => ({ authConfig: {} }));
vi.mock("next/server", () => ({
  NextResponse: { next: vi.fn(), json: vi.fn(), redirect: vi.fn() },
}));

import { isDisplayRoute } from "../middleware";

describe("isDisplayRoute — allowlist explícita del reproductor TV", () => {
  // ── Rutas permitidas ──────────────────────────────────────────────────────
  it("permite /display", () => expect(isDisplayRoute("/display")).toBe(true));
  it("permite /display/setup", () => expect(isDisplayRoute("/display/setup")).toBe(true));
  it("permite /display/player", () => expect(isDisplayRoute("/display/player")).toBe(true));
  it("permite /api/display/pair", () => expect(isDisplayRoute("/api/display/pair")).toBe(true));
  it("permite /api/display/playlist", () => expect(isDisplayRoute("/api/display/playlist")).toBe(true));
  it("permite /api/display/assets/slide-123", () => expect(isDisplayRoute("/api/display/assets/slide-123")).toBe(true));
  it("permite /api/display/assets/slide-abc?v=1234567890", () => {
    // El middleware recibe solo el pathname, sin query string
    expect(isDisplayRoute("/api/display/assets/slide-abc")).toBe(true);
  });

  // ── Rutas NO permitidas (deben pasar por NextAuth) ─────────────────────────
  it("bloquea /api/display/admin (ruta desconocida)", () => {
    expect(isDisplayRoute("/api/display/admin")).toBe(false);
  });
  it("bloquea /api/display (sin subruta)", () => {
    expect(isDisplayRoute("/api/display")).toBe(false);
  });
  it("bloquea /api/display/assets (sin slideId)", () => {
    expect(isDisplayRoute("/api/display/assets")).toBe(false);
  });
  it("bloquea /api/display/assets/ (slash sin id)", () => {
    expect(isDisplayRoute("/api/display/assets/")).toBe(false);
  });
  it("bloquea /api/display/cualquier-ruta-futura", () => {
    expect(isDisplayRoute("/api/display/stats")).toBe(false);
    expect(isDisplayRoute("/api/display/health")).toBe(false);
    expect(isDisplayRoute("/api/display/devices")).toBe(false);
  });
  it("bloquea rutas admin aunque empiecen parecido", () => {
    expect(isDisplayRoute("/api/showcase/slides")).toBe(false);
    expect(isDisplayRoute("/api/showcase/devices")).toBe(false);
  });
  it("bloquea /display/admin (página TV desconocida)", () => {
    expect(isDisplayRoute("/display/admin")).toBe(false);
  });
});
