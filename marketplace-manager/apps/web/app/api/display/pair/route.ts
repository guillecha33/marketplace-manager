/**
 * POST /api/display/pair
 * El TV Box canjea el código de 8 dígitos para obtener su token de dispositivo.
 *
 * Seguridad:
 * - Protección por IP: máximo 10 intentos por IP en 15 minutos (en memoria).
 * - Protección por dispositivo: máximo 5 intentos fallidos por código vigente.
 *   Al alcanzar 5 fallos, el código queda bloqueado hasta su expiración natural.
 *   El bloqueo nunca supera el TTL restante del código.
 * - El código se valida contra SHA-256(código) — sin texto plano en BD.
 * - Consumo atómico: updateMany con condición sobre pairingCodeHash previene
 *   que dos peticiones simultáneas consuman el mismo código.
 * - El incremento de intentos es atómico via updateMany con lock optimista
 *   (WHERE pairingAttempts = valor_leído) para evitar carreras concurrentes.
 * - El token generado se devuelve en cookie HttpOnly, Secure, SameSite=Strict.
 * - El token nunca aparece en el body de la respuesta.
 *
 * Orden de comprobaciones:
 *   1. Rate limit por IP (memoria, O(1))
 *   2. Buscar dispositivo por deviceId
 *   3. Expiración del código (lazy reset) — ANTES que el bloqueo
 *   4. Bloqueo por intentos (pairingLockedUntil)
 *   5. Verificación del código
 *   6. Actualización atómica (éxito o fallo)
 *
 * Identificación de IP para rate limiting:
 *   En producción, Cloudflare establece CF-Connecting-IP con la IP real del cliente.
 *   NOTA: Con Global AOP este header no garantiza que la petición provenga de
 *   nuestra cuenta CF. No confiar completamente en él hasta completar Per-hostname AOP.
 *   X-Forwarded-For puede ser manipulado por el cliente antes de llegar a CF.
 *   Prioridad: CF-Connecting-IP → X-Real-IP → X-Forwarded-For → "unknown"
 *
 * Respuestas:
 *   200 { deviceId, name }  → vinculación exitosa, cookie establecida
 *   400 { error }           → código inválido o expirado (sin revelar cuál)
 *   429 { error }           → demasiados intentos (por IP o por dispositivo)
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  generateDeviceToken,
  hashPairingCode,
  DISPLAY_COOKIE,
} from "@/lib/display-auth";
import { z } from "zod";

// ── Rate limiting en memoria (por IP) ──────────────────────────────────────────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const MAX_IP_ATTEMPTS = 10;
const IP_WINDOW_MS = 15 * 60 * 1000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    return true;
  }

  if (entry.count >= MAX_IP_ATTEMPTS) return false;

  entry.count++;
  return true;
}

// ── Protección por dispositivo ─────────────────────────────────────────────────
// Máximo de intentos fallidos permitidos antes de bloquear el código vigente.
// Al alcanzar el límite, pairingLockedUntil se fija en pairingExpiresAt:
//   - el bloqueo nunca supera el TTL restante del código.
//   - el bloqueo se limpia automáticamente cuando el código expira (lazy reset).
// Un código nuevo generado por el admin resetea pairingAttempts a 0.
const MAX_PAIRING_ATTEMPTS = 5;

const pairSchema = z.object({
  code: z.string().length(8).regex(/^\d{8}$/),
  deviceId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  // 1. Rate limit por IP
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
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

    // 2. Buscar dispositivo solo por deviceId
    const device = await db.displayDevice.findFirst({
      where: { id: deviceId },
      select: {
        id: true,
        name: true,
        pairingCodeHash: true,
        pairingExpiresAt: true,
        pairingAttempts: true,
        pairingLockedUntil: true,
      },
    });

    if (!device) {
      // Respuesta genérica: no revelar si el ID no existe
      return NextResponse.json(
        { error: "Código inválido o expirado" },
        { status: 400 }
      );
    }

    // 3. Comprobar expiración ANTES que el bloqueo (lazy reset)
    const codeExpired =
      !device.pairingCodeHash ||
      !device.pairingExpiresAt ||
      device.pairingExpiresAt <= now;

    if (codeExpired) {
      // Reset lazy: limpiar contadores si quedan pendientes
      if (device.pairingAttempts > 0 || device.pairingLockedUntil !== null) {
        db.displayDevice
          .update({
            where: { id: device.id },
            data: {
              pairingAttempts: 0,
              pairingLockedUntil: null,
              pairingCodeHash: null,
              pairingExpiresAt: null,
            },
          })
          .catch(() => {});
      }
      return NextResponse.json(
        { error: "Código inválido o expirado" },
        { status: 400 }
      );
    }

    // 4. Comprobar bloqueo por intentos
    if (device.pairingLockedUntil && device.pairingLockedUntil > now) {
      return NextResponse.json(
        { error: "Código bloqueado. Genera un nuevo código." },
        { status: 429 }
      );
    }

    // 5. Verificar el código
    const codeHash = hashPairingCode(code);

    if (device.pairingCodeHash !== codeHash) {
      // Incremento atómico con lock optimista sobre pairingAttempts.
      // Si una petición concurrente ya modificó pairingAttempts, el WHERE no coincide
      // y count=0. En ese caso el incremento no se aplica (ya lo hizo la otra petición),
      // pero devolvemos el mismo error al cliente.
      const newAttempts = device.pairingAttempts + 1;
      const hitLimit = newAttempts >= MAX_PAIRING_ATTEMPTS;

      await db.displayDevice.updateMany({
        where: {
          id: device.id,
          pairingAttempts: device.pairingAttempts, // lock optimista
        },
        data: {
          pairingAttempts: { increment: 1 },
          ...(hitLimit && { pairingLockedUntil: device.pairingExpiresAt }),
        },
      });

      return NextResponse.json(
        { error: "Código inválido o expirado" },
        { status: 400 }
      );
    }

    // 6. Código correcto — consumo atómico
    // updateMany con condición pairingCodeHash garantiza que si dos peticiones
    // simultáneas pasan la verificación, solo una consuma el código.
    const { token, tokenHash } = generateDeviceToken();

    const { count } = await db.displayDevice.updateMany({
      where: {
        id: device.id,
        pairingCodeHash: codeHash, // previene doble consumo concurrente
      },
      data: {
        tokenHash,
        pairingCodeHash: null,
        pairingExpiresAt: null,
        pairingAttempts: 0,
        pairingLockedUntil: null,
        active: true,
      },
    });

    if (count === 0) {
      // Otra petición concurrente consumió el código primero
      return NextResponse.json(
        { error: "Código inválido o expirado" },
        { status: 400 }
      );
    }

    const res = NextResponse.json({
      deviceId: device.id,
      name: device.name,
    });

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
