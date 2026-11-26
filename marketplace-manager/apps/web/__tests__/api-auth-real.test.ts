/**
 * Tests de requireSyncKey usando la implementación REAL (sin mock).
 *
 * No se mockea @/lib/api-auth — se prueba la lógica real de validación
 * de la cabecera X-Sync-Key contra la variable de entorno DISFRACES_MARY_SYNC_KEY.
 *
 * Casos cubiertos:
 *  1. Clave correcta → retorna null
 *  2. Sin cabecera X-Sync-Key → retorna Response 401
 *  3. Clave incorrecta → retorna Response 401
 *  4. Sin variable de entorno DISFRACES_MARY_SYNC_KEY → retorna Response 503
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";

// Importar desde lib/sync-key.ts directamente (sin dependencia de next-auth)
// para poder testear la implementación real sin problemas de resolución de módulos.
import { requireSyncKey } from "@/lib/sync-key";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Construye un objeto con Headers simulando una Request de Next.js */
function makeRequestWithKey(key: string | null): { headers: Headers } {
  const headers = new Headers();
  if (key !== null) {
    headers.set("x-sync-key", key);
  }
  return { headers };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("requireSyncKey — implementación real (sin mock)", () => {
  const TEST_KEY = "test-key-123";
  const originalKey = process.env.DISFRACES_MARY_SYNC_KEY;

  beforeEach(() => {
    // Configurar la clave de entorno antes de cada test
    process.env.DISFRACES_MARY_SYNC_KEY = TEST_KEY;
  });

  afterEach(() => {
    // Restaurar el valor original para no contaminar otros tests
    if (originalKey === undefined) {
      delete process.env.DISFRACES_MARY_SYNC_KEY;
    } else {
      process.env.DISFRACES_MARY_SYNC_KEY = originalKey;
    }
  });

  // ── Caso 1: Clave correcta → null ─────────────────────────────────────────

  it("retorna null cuando la clave X-Sync-Key coincide con la variable de entorno", () => {
    const request = makeRequestWithKey(TEST_KEY);
    const result = requireSyncKey(request);
    expect(result).toBeNull();
  });

  // ── Caso 2: Sin cabecera X-Sync-Key → 401 ─────────────────────────────────

  it("retorna Response 401 cuando no se envía la cabecera X-Sync-Key", async () => {
    const request = makeRequestWithKey(null);
    const result = requireSyncKey(request);

    expect(result).not.toBeNull();
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(401);

    const body = await (result as Response).json();
    expect(body.error).toMatch(/clave de sincronización/i);
  });

  // ── Caso 3: Clave incorrecta → 401 ────────────────────────────────────────

  it("retorna Response 401 cuando la clave enviada es incorrecta", async () => {
    const request = makeRequestWithKey("clave-incorrecta-xyz");
    const result = requireSyncKey(request);

    expect(result).not.toBeNull();
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(401);

    const body = await (result as Response).json();
    expect(body.error).toMatch(/clave de sincronización/i);
  });

  // ── Caso 4: Sin variable de entorno → 503 ─────────────────────────────────

  it("retorna Response 503 cuando DISFRACES_MARY_SYNC_KEY no está configurada", async () => {
    delete process.env.DISFRACES_MARY_SYNC_KEY;

    const request = makeRequestWithKey(TEST_KEY);
    const result = requireSyncKey(request);

    expect(result).not.toBeNull();
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(503);

    const body = await (result as Response).json();
    expect(body.error).toMatch(/sincronización no configurada/i);
  });
});
