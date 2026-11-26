/**
 * Helper para mockear autenticación en tests de rutas de API.
 *
 * Uso:
 *   import { mockAuthenticatedSession, mockUnauthenticated } from "./helpers/mock-auth";
 *
 *   vi.mock("@/lib/api-auth", () => mockApiAuth);
 *
 *   // Para cambiar el estado en un test específico:
 *   beforeEach(() => mockAuthenticatedSession());
 *   it("sin sesión → 401", async () => { mockUnauthenticated(); ... });
 */
import { vi } from "vitest";
import { NextResponse } from "next/server";

export const fakeSession = {
  user: { id: "user-admin-1", email: "admin@test.com", name: "Admin", role: "ADMIN" },
  expires: "2099-01-01T00:00:00.000Z",
};

/** Estado actual del mock — mutable entre tests */
let _authenticated = true;
let _role = "ADMIN";

export function mockAuthenticatedSession(role = "ADMIN") {
  _authenticated = true;
  _role = role;
}

export function mockUnauthenticated() {
  _authenticated = false;
}

/** Objeto listo para usar en vi.mock("@/lib/api-auth", ...) */
export const mockApiAuth = {
  requireSession: vi.fn(async () => {
    if (!_authenticated) {
      return NextResponse.json(
        { error: "No autenticado. Inicia sesión para continuar." },
        { status: 401 }
      );
    }
    return { ...fakeSession, user: { ...fakeSession.user, role: _role } };
  }),
  requireRole: vi.fn((session: { user: { role?: string } }, role: string) => {
    if (session?.user?.role !== role) {
      return NextResponse.json({ error: "No autorizado.", required: role }, { status: 403 });
    }
    return null;
  }),
  requireAnyRole: vi.fn((session: { user: { role?: string } }, roles: string[]) => {
    if (!session?.user?.role || !roles.includes(session.user.role)) {
      return NextResponse.json(
        { error: "No autorizado.", required: roles.join(" | ") },
        { status: 403 }
      );
    }
    return null;
  }),
  requireSyncKey: vi.fn(() => null),
};
