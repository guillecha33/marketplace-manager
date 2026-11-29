/**
 * Autenticación de dispositivos móviles (Android APK).
 * Token Bearer en header Authorization en lugar de cookie.
 */
import { randomBytes, createHash } from "node:crypto";

export const MOBILE_TOKEN_HEADER = "authorization"; // "Bearer {token}"
export const PAIRING_CODE_DIGITS = 8;
export const PAIRING_TTL_MS = 10 * 60 * 1000; // 10 minutos
export const MAX_PAIRING_ATTEMPTS = 5;
export const MAX_IP_ATTEMPTS = 10;
export const IP_WINDOW_MS = 15 * 60 * 1000;

export function generateDeviceToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  return { token, tokenHash };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generatePairingCode(): { code: string; codeHash: string; expiresAt: Date } {
  const n = randomBytes(4).readUInt32BE(0) % 100_000_000;
  const code = n.toString().padStart(PAIRING_CODE_DIGITS, "0");
  const codeHash = hashPairingCode(code);
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);
  return { code, codeHash, expiresAt };
}

export function hashPairingCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

/** Extrae el token Bearer del header Authorization. null si no hay o formato inválido. */
export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") return null;
  return parts[1] ?? null;
}
