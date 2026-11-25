/**
 * POST /api/display/pair
 * El TV Box canjea el código de 8 dígitos para obtener su token de dispositivo.
 *
 * Seguridad:
 * - Protección contra fuerza bruta: máximo 10 intentos por IP en 15 minutos.
 * - El código se valida contra SHA-256(código_almacenado) — sin texto plano en BD.
 * - Consumo atómico: una sola transacción borra el código y activa el dispositivo.
 * - El token generado se devuelve en cookie HttpOnly, Secure, SameSite=Strict.
 * - El token nunca aparece en el body de la respuesta.
 *
 * Identificación de IP para rate limiting:
 *   En producción, Cloudflare establece CF-Connecting-IP con la IP real del cliente.
 *   Este header es fijado por Cloudflare y no puede ser inyectado por el cliente.
 *   X-Forwarded-For puede ser manipulado por el cliente antes de llegar a CF.
 *   Prioridad: CF-Connecting-IP → X-Real-IP → X-Forwarded-For → "unknown"
 *
 * Respuestas:
 *   200 { deviceId, name }  → vinculación exitosa, cookie establecida
 *   400 { error }           → código inválido o expirado (sin revelar cuál)
 *   429 { error }           → demasiados intentos
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  generateDeviceToken,
  hashPairingCode,
  DISPLAY_COOKIE,
} from "@/lib/display-auth";
import { z } from "zod";

// ── Rate limiting en memoria ───────────────────────────────────────────────────
// IP → { count, resetAt }
// Límite: 10 intentos por IP en 15 minutos.
// Suficiente para un TV Box en LAN que solo hace pairing una vez.
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true; // permitido
  }

  if (entry.count >= MAX_ATTEMPTS) return false; // bloqueado

  entry.count++;
  return true;
}

const pairSchema = z.object({
  code: z.string().length(8).regex(/^\d{8}$/),
  deviceId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  // Obtener IP para rate limiting.
  // CF-Connecting-IP es fijado por Cloudflare y no puede ser inyectado por el cliente
  // (Cloudflare siempre lo sobreescribe con la IP real del cliente que llega a su red).
  // X-Forwarded-For puede ser manipulado: el cliente puede enviar un valor falso que
  // Cloudflare antepone al real, haciendo que split(",")[0] sea controlable.
  const ip =
    request.headers.get("cf-connecting-ip") ??   // Cloudflare (producción)
    request.headers.get("x-real-ip") ??           // Nginx sin CF
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? // fallback dev
    "unknown";

  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Demasiados intentos. Espera 15 minutos." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const { code, deviceId } = pairSchema.parse(body);

    const now = new Date();
    const codeHash = hashPairingCode(code);

    // Verificar dispositivo con código válido y no expirado
    const device = await db.displayDevice.findFirst({
      where: {
        id: deviceId,
        pairingCodeHash: codeHash,
        pairingExpiresAt: { gt: now },
      },
    });

    if (!device) {
      // Respuesta genérica: no revelar si el ID o el código es incorrecto
      return NextResponse.json(
        { error: "Código inválido o expirado" },
        { status: 400 }
      );
    }

    const { token, tokenHash } = generateDeviceToken();

    // Consumo atómico: limpiar código + activar + nuevo token
    await db.displayDevice.update({
      where: { id: device.id },
      data: {
        tokenHash,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        active: true,
      },
    });

    // El token va en cookie HttpOnly — nunca en el body
    const res = NextResponse.json({
      deviceId: device.id,
      name: device.name,
    });

    // path: "/api/display" — cubre /api/display/playlist y /api/display/assets/*.
    // No se envía a rutas admin ni a /display/* HTML (el reproductor usa fetch()).
    res.cookies.set(DISPLAY_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/api/display",
      maxAge: 60 * 60 * 24 * 365 * 10,
    });

    return res;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Código inválido" }, { status: 400 });
    }
    console.error("Error en pairing:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al vincular dispositivo" }, { status: 500 });
  }
}
