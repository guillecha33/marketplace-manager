/**
 * Tests para lib/display-auth.ts
 * Verifica la generación y verificación de tokens y códigos de vinculación.
 */

import { describe, it, expect } from "vitest";
import {
  generateDeviceToken,
  hashToken,
  generatePairingCode,
  hashPairingCode,
  PAIRING_CODE_DIGITS,
  PAIRING_TTL_MS,
} from "../lib/display-auth";

describe("generateDeviceToken", () => {
  it("genera token de 64 chars hex (256 bits)", () => {
    const { token } = generateDeviceToken();
    expect(token).toHaveLength(64);
    expect(/^[0-9a-f]+$/.test(token)).toBe(true);
  });

  it("genera tokenHash de 64 chars hex (SHA-256)", () => {
    const { tokenHash } = generateDeviceToken();
    expect(tokenHash).toHaveLength(64);
    expect(/^[0-9a-f]+$/.test(tokenHash)).toBe(true);
  });

  it("tokenHash == SHA-256(token)", () => {
    const { token, tokenHash } = generateDeviceToken();
    expect(hashToken(token)).toBe(tokenHash);
  });

  it("genera tokens únicos en cada llamada", () => {
    const a = generateDeviceToken();
    const b = generateDeviceToken();
    expect(a.token).not.toBe(b.token);
    expect(a.tokenHash).not.toBe(b.tokenHash);
  });
});

describe("hashToken", () => {
  it("produce el mismo hash para el mismo token", () => {
    const { token } = generateDeviceToken();
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it("produce hashes distintos para tokens distintos", () => {
    const a = generateDeviceToken();
    const b = generateDeviceToken();
    expect(hashToken(a.token)).not.toBe(hashToken(b.token));
  });
});

describe("generatePairingCode", () => {
  it("genera código de exactamente 8 dígitos", () => {
    const { code } = generatePairingCode();
    expect(code).toHaveLength(PAIRING_CODE_DIGITS);
    expect(/^\d{8}$/.test(code)).toBe(true);
  });

  it("codeHash == SHA-256(code)", () => {
    const { code, codeHash } = generatePairingCode();
    expect(hashPairingCode(code)).toBe(codeHash);
  });

  it("expiresAt es ~10 minutos en el futuro", () => {
    const before = Date.now();
    const { expiresAt } = generatePairingCode();
    const after = Date.now();

    const exp = expiresAt.getTime();
    expect(exp).toBeGreaterThanOrEqual(before + PAIRING_TTL_MS - 100);
    expect(exp).toBeLessThanOrEqual(after + PAIRING_TTL_MS + 100);
  });

  it("códigos distintos en llamadas sucesivas (entropía)", () => {
    const codes = new Set(Array.from({ length: 20 }, () => generatePairingCode().code));
    // Con 100M combinaciones es extremadamente improbable un duplicado en 20 intentos
    expect(codes.size).toBeGreaterThan(15);
  });

  it("codeHash de 64 chars hex (SHA-256)", () => {
    const { codeHash } = generatePairingCode();
    expect(codeHash).toHaveLength(64);
    expect(/^[0-9a-f]+$/.test(codeHash)).toBe(true);
  });
});
