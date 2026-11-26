/**
 * Autenticación de dispositivos TV — tokens opacos y códigos de vinculación.
 *
 * Diseño de seguridad:
 *   - Token: 256 bits aleatorios (randomBytes(32) → hex).
 *     Solo se almacena SHA-256(token) en BD; nunca el token original.
 *   - Código de vinculación: 8 dígitos aleatorios, duración 10 min, uso único.
 *     Solo se almacena SHA-256(code) en BD; nunca el código original.
 *   - Cookie: HttpOnly, Secure en producción, SameSite=Strict, path=/display.
 *   - El token autenticado en DB se compara con el hash — ninguna comparación
 *     de secretos en texto plano en memoria durante la validación.
 */

import { randomBytes, createHash } from "node:crypto";
import type { NextResponse } from "next/server";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";

// ── Constantes ─────────────────────────────────────────────────────────────────

export const DISPLAY_COOKIE = "display-token";
export const PAIRING_CODE_DIGITS = 8;
export const PAIRING_TTL_MS = 10 * 60 * 1000; // 10 minutos

// ── Token de dispositivo (256 bits) ───────────────────────────────────────────

/**
 * Genera un token opaco de 256 bits y su hash SHA-256.
 * @returns { token, tokenHash } — token se entrega al dispositivo, tokenHash se guarda en BD.
 */
export function generateDeviceToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  return { token, tokenHash };
}

/** SHA-256 del token para comparar contra el valor almacenado en BD. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ── Código de vinculación (8 dígitos) ─────────────────────────────────────────

/**
 * Genera un código de vinculación de 8 dígitos aleatorios y su hash SHA-256.
 * @returns { code, codeHash, expiresAt }
 */
export function generatePairingCode(): {
  code: string;
  codeHash: string;
  expiresAt: Date;
} {
  // Usar randomBytes para evitar sesgos de Math.random()
  const n = randomBytes(4).readUInt32BE(0) % 100_000_000;
  const code = n.toString().padStart(PAIRING_CODE_DIGITS, "0");
  const codeHash = hashPairingCode(code);
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);
  return { code, codeHash, expiresAt };
}

/** SHA-256 del código de vinculación para comparar contra BD. */
export function hashPairingCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

// ── Cookie del dispositivo ─────────────────────────────────────────────────────

/** Opciones de la cookie de autenticación del reproductor.
 *
 * path: "/api/display" — cubre exactamente las rutas que necesitan la cookie:
 *   /api/display/playlist  (autenticación de la playlist)
 *   /api/display/assets/*  (proxy autenticado de imágenes)
 * El navegador NO enviará la cookie a rutas admin ni a /display/* (HTML).
 * El reproductor llama a estas rutas con fetch() desde JS, donde SameSite=Strict
 * es suficiente protección.
 */
function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/api/display",
    maxAge: 60 * 60 * 24 * 365 * 10, // 10 años
  };
}

/** Establece la cookie de autenticación del reproductor en la respuesta. */
export function setDisplayCookie(
  res: ReturnType<typeof NextResponse.json> | ReturnType<typeof import("next/server").NextResponse.redirect>,
  token: string
): void {
  res.cookies.set(DISPLAY_COOKIE, token, cookieOptions());
}

/** Lee el token de la cookie de la solicitud. Retorna null si no existe. */
export function getDisplayTokenFromCookies(
  cookies: ReadonlyRequestCookies
): string | null {
  return cookies.get(DISPLAY_COOKIE)?.value ?? null;
}

/** Elimina la cookie del reproductor (logout del dispositivo). */
export function clearDisplayCookie(
  res: ReturnType<typeof NextResponse.json>
): void {
  res.cookies.set(DISPLAY_COOKIE, "", {
    ...cookieOptions(),
    maxAge: 0,
  });
}
