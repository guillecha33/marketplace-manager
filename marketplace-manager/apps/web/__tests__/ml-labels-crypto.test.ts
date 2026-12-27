/**
 * Tests para lib/ml-labels/crypto.ts — cifrado AES-256-GCM de tokens ML.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Generar una clave de test válida (32 bytes hex = 64 chars)
const TEST_KEY = "a".repeat(64);

describe("ml-labels/crypto", () => {
  const originalEnv = process.env.ML_TOKEN_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.ML_TOKEN_ENCRYPTION_KEY = TEST_KEY;
    vi.resetModules();
  });

  afterEach(() => {
    if (originalEnv) {
      process.env.ML_TOKEN_ENCRYPTION_KEY = originalEnv;
    } else {
      delete process.env.ML_TOKEN_ENCRYPTION_KEY;
    }
  });

  it("cifra y descifra un token correctamente", async () => {
    const { encryptToken, decryptToken } = await import(
      "../lib/ml-labels/crypto"
    );
    const original = "APP_USR-1234567890abcdef-012345-abcdefabcdef-123456789";
    const encrypted = encryptToken(original);
    const decrypted = decryptToken(encrypted);
    expect(decrypted).toBe(original);
  });

  it("el cifrado produce resultados diferentes cada vez (IV único)", async () => {
    const { encryptToken } = await import("../lib/ml-labels/crypto");
    const token = "test-token-12345";
    const enc1 = encryptToken(token);
    const enc2 = encryptToken(token);
    expect(enc1).not.toBe(enc2); // IVs diferentes
  });

  it("formato del cifrado es iv:authTag:ciphertext (hex)", async () => {
    const { encryptToken } = await import("../lib/ml-labels/crypto");
    const encrypted = encryptToken("test");
    const parts = encrypted.split(":");
    expect(parts).toHaveLength(3);
    // IV = 12 bytes = 24 hex chars
    expect(parts[0]).toHaveLength(24);
    // Auth tag = 16 bytes = 32 hex chars
    expect(parts[1]).toHaveLength(32);
    // Ciphertext > 0
    expect(parts[2].length).toBeGreaterThan(0);
  });

  it("lanza error con clave inválida (corta)", async () => {
    process.env.ML_TOKEN_ENCRYPTION_KEY = "too-short";
    vi.resetModules();
    const { encryptToken } = await import("../lib/ml-labels/crypto");
    expect(() => encryptToken("test")).toThrow("ML_TOKEN_ENCRYPTION_KEY");
  });

  it("lanza error sin clave configurada", async () => {
    delete process.env.ML_TOKEN_ENCRYPTION_KEY;
    vi.resetModules();
    const { encryptToken } = await import("../lib/ml-labels/crypto");
    expect(() => encryptToken("test")).toThrow("ML_TOKEN_ENCRYPTION_KEY");
  });

  it("lanza error al descifrar formato inválido", async () => {
    const { decryptToken } = await import("../lib/ml-labels/crypto");
    expect(() => decryptToken("invalid-data")).toThrow(
      "Formato de token cifrado inválido"
    );
  });

  it("lanza error al descifrar con datos corruptos", async () => {
    const { decryptToken } = await import("../lib/ml-labels/crypto");
    // Formato correcto pero datos inventados → falla autenticación GCM
    const fakeIv = "a".repeat(24);
    const fakeTag = "b".repeat(32);
    const fakeCipher = "c".repeat(20);
    expect(() =>
      decryptToken(`${fakeIv}:${fakeTag}:${fakeCipher}`)
    ).toThrow();
  });

  it("generateEncryptionKey produce 64 chars hex", async () => {
    const { generateEncryptionKey } = await import(
      "../lib/ml-labels/crypto"
    );
    const key = generateEncryptionKey();
    expect(key).toHaveLength(64);
    expect(/^[0-9a-f]{64}$/.test(key)).toBe(true);
  });

  it("cifra y descifra tokens largos (refresh tokens ML)", async () => {
    const { encryptToken, decryptToken } = await import(
      "../lib/ml-labels/crypto"
    );
    const longToken = "TG-" + "x".repeat(200);
    const encrypted = encryptToken(longToken);
    const decrypted = decryptToken(encrypted);
    expect(decrypted).toBe(longToken);
  });
});
