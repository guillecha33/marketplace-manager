/**
 * POST /api/mobile/pair
 * La APK canjea el código de 8 dígitos para obtener su token de dispositivo.
 *
 * Seguridad:
 * - Rate limit por IP: máximo 10 intentos por IP en 15 minutos (en memoria).
 * - Rate limit por código: máximo 5 intentos fallidos antes de bloquear.
 * - El código se valida contra SHA-256(código) — sin texto plano en BD.
 * - Consumo atómico: updateMany con condición sobre usedAt=null previene
 *   que dos peticiones simultáneas consuman el mismo código.
 * - El token se devuelve en el BODY (no en cookie — es app nativa Android).
 *   La APK lo almacena en Android Keystore.
 *
 * Respuestas:
 *   200 { deviceId, deviceName, token }  → vinculación exitosa
 *   400 { error }                        → código inválido o expirado
 *   429 { error }                        → demasiados intentos
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  generateDeviceToken,
  hashPairingCode,
  MAX_PAIRING_ATTEMPTS,
  MAX_IP_ATTEMPTS,
  IP_WINDOW_MS,
} from "@/lib/mobile-auth";
import { z } from "zod";

// ── Rate limiting en memoria (por IP) ──────────────────────────────────────────
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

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

const pairSchema = z.object({
  code: z.string().length(8).regex(/^\d{8}$/),
  deviceName: z.string().min(1).max(100).trim(),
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
    const { code, deviceName } = pairSchema.parse(body);
    const now = new Date();
    const codeHash = hashPairingCode(code);

    // 2. Buscar el código por su hash
    const pairCode = await db.mobilePairCode.findUnique({
      where: { codeHash },
      select: {
        id: true,
        codeHash: true,
        expiresAt: true,
        usedAt: true,
        attempts: true,
        lockedUntil: true,
        deviceName: true,
        createdById: true,
      },
    });

    // Respuesta genérica para no revelar si el código existe
    const INVALID = NextResponse.json(
      { error: "Código inválido o expirado" },
      { status: 400 }
    );

    if (!pairCode) return INVALID;

    // 3. Ya usado
    if (pairCode.usedAt) return INVALID;

    // 4. Expirado (lazy reset)
    if (pairCode.expiresAt <= now) {
      if (pairCode.attempts > 0 || pairCode.lockedUntil) {
        db.mobilePairCode
          .update({
            where: { id: pairCode.id },
            data: { attempts: 0, lockedUntil: null },
          })
          .catch(() => {});
      }
      return INVALID;
    }

    // 5. Bloqueado por intentos
    if (pairCode.lockedUntil && pairCode.lockedUntil > now) {
      return NextResponse.json(
        { error: "Código bloqueado. Genera un nuevo código." },
        { status: 429 }
      );
    }

    // 6. Código correcto — consumo atómico
    const { token, tokenHash } = generateDeviceToken();

    // Marcar el código como usado con todas las condiciones en el WHERE (CAS)
    const updated = await db.mobilePairCode.updateMany({
      where: {
        id: pairCode.id,
        codeHash: pairCode.codeHash,
        usedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: MAX_PAIRING_ATTEMPTS },
        OR: [
          { lockedUntil: null },
          { lockedUntil: { lte: now } },
        ],
      },
      data: { usedAt: now, attempts: 0, lockedUntil: null },
    });

    if (updated.count === 0) {
      // Otra petición concurrente consumió el código, o condición de seguridad falló.
      // Incrementar attempts y bloquear si se supera el límite.
      const newAttempts = pairCode.attempts + 1;
      db.mobilePairCode
        .update({
          where: { id: pairCode.id, usedAt: null },
          data: {
            attempts: { increment: 1 },
            ...(newAttempts >= MAX_PAIRING_ATTEMPTS && {
              lockedUntil: new Date(now.getTime() + 15 * 60 * 1000),
            }),
          },
        })
        .catch(() => {});
      return INVALID;
    }

    // Crear el dispositivo móvil
    const device = await db.mobileDevice.create({
      data: {
        name: deviceName,
        tokenHash,
        createdById: pairCode.createdById,
      },
    });

    return NextResponse.json({
      deviceId: device.id,
      deviceName: device.name,
      token, // La APK almacena esto en Android Keystore
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Código inválido" }, { status: 400 });
    }
    console.error(
      "[mobile/pair] Error:",
      error instanceof Error ? error.message : String(error)
    );
    return NextResponse.json(
      { error: "Error al vincular dispositivo" },
      { status: 500 }
    );
  }
}
