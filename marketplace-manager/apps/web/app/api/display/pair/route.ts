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
 * - Intentos concurrentes: CAS (compare-and-swap) con retry acotado.
 *   Cuando el incremento falla por concurrencia (count=0), se re-lee el estado
 *   y se reintenta siempre que el hash y la expiración pertenezcan al mismo código.
 *   Si el código fue regenerado (hash o expiración cambió), se para: no contaminar
 *   el nuevo código con una petición iniciada bajo la generación anterior.
 * - El token generado se devuelve en cookie HttpOnly, Secure, SameSite=Strict.
 * - El token nunca aparece en el body de la respuesta.
 *
 * Semántica de `active`:
 *   active=false → dispositivo no activo actualmente. Cubre dos estados:
 *     (a) creado pero aún no vinculado (estado inicial),
 *     (b) revocado por el admin (PATCH /api/showcase/devices/[id] con active=false).
 *   active=true  → dispositivo vinculado y autorizado.
 *   En el consumo del código se exige active=false para impedir que una petición
 *   de pairing active un dispositivo que ya estaba activo (p.ej. doble consumo).
 *   Para re-vincular un dispositivo revocado, el flujo es:
 *     revocar (PATCH active=false) → generar código → pairing.
 *
 * Orden de comprobaciones:
 *   1. Rate limit por IP (memoria, O(1))
 *   2. Buscar dispositivo por deviceId
 *   3. Expiración del código (lazy reset) — ANTES que el bloqueo
 *   4. Bloqueo por intentos (pairingLockedUntil)
 *   5. Verificación del código
 *   6a. Fallo: CAS de intentos con retry acotado por generación de código
 *   6b. Éxito: consumo atómico con validación completa en BD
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

// Número máximo de reintentos de CAS cuando el único conflicto es pairingAttempts.
// Un atacante con N IPs lanzará N peticiones concurrentes; con MAX_CAS_RETRIES=5
// cada petición puede capturar hasta 6 incrementos antes de rendirse.
// Si el código fue regenerado (otro hash/expiración), el retry se detiene en la primera
// re-lectura sin consumir el intento de la nueva generación.
const MAX_CAS_RETRIES = 5;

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
      // 6a. Fallo — CAS de intentos con retry acotado por generación de código.
      //
      // Problema a resolver: N peticiones concurrentes leen el mismo pairingAttempts.
      // Solo una gana el CAS; las demás reciben count=0. Sin retry, N-1 intentos se
      // pierden y el atacante puede hacer más de MAX intentos efectivos.
      //
      // Solución: al recibir count=0, re-leer y distinguir:
      //   - Si cambió pairingCodeHash o pairingExpiresAt → el admin generó un código nuevo.
      //     Parar: no tocar la nueva generación con esta petición obsoleta.
      //   - Si solo cambió pairingAttempts → otra petición concurrente ganó el CAS.
      //     Reintentar con el valor actualizado (hasta MAX_CAS_RETRIES veces).
      //   - Si pairingAttempts >= MAX o hay bloqueo activo → parar: ya está bloqueado.

      let currentAttempts = device.pairingAttempts;

      for (let retry = 0; retry <= MAX_CAS_RETRIES; retry++) {
        const newAttempts = currentAttempts + 1;
        const hitLimit = newAttempts >= MAX_PAIRING_ATTEMPTS;

        const { count } = await db.displayDevice.updateMany({
          where: {
            id: device.id,
            pairingCodeHash: device.pairingCodeHash,  // ancla a esta generación de código
            pairingExpiresAt: device.pairingExpiresAt, // ancla a esta generación de código
            pairingAttempts: currentAttempts,          // CAS exacto de intentos
          },
          data: {
            pairingAttempts: { increment: 1 },
            ...(hitLimit && { pairingLockedUntil: device.pairingExpiresAt }),
          },
        });

        if (count === 1) break; // CAS aplicado

        if (retry === MAX_CAS_RETRIES) break; // reintentos agotados

        // Re-leer para decidir si reintentar
        const refreshed = await db.displayDevice.findFirst({
          where: { id: device.id },
          select: {
            pairingCodeHash: true,
            pairingExpiresAt: true,
            pairingAttempts: true,
            pairingLockedUntil: true,
          },
        });

        if (!refreshed) break; // dispositivo eliminado mientras procesábamos

        // Si el código fue regenerado → parar, no contaminar la nueva generación
        if (
          refreshed.pairingCodeHash !== device.pairingCodeHash ||
          refreshed.pairingExpiresAt?.getTime() !== device.pairingExpiresAt?.getTime()
        ) break;

        // Si ya alcanzó el límite o hay bloqueo activo → parar (ya está manejado)
        if (
          refreshed.pairingAttempts >= MAX_PAIRING_ATTEMPTS ||
          (refreshed.pairingLockedUntil && refreshed.pairingLockedUntil > now)
        ) break;

        // Solo pairingAttempts cambió → reintentar con valor actualizado
        currentAttempts = refreshed.pairingAttempts;
      }

      return NextResponse.json(
        { error: "Código inválido o expirado" },
        { status: 400 }
      );
    }

    // 6b. Código correcto — consumo atómico con validación completa en BD.
    //
    // El WHERE repite TODAS las condiciones leídas y añade guardas temporales:
    //   - active=false: dispositivo no activo (no vinculado o revocado).
    //     Impide consumir el código en un dispositivo ya activo.
    //   - pairingCodeHash: el código no fue regenerado por el admin.
    //   - pairingExpiresAt = valor exacto leído Y > now:
    //       Ancla al valor observado (evita que una petición antigua consuma
    //       un nuevo código aunque numéricamente coincidan) Y comprueba que
    //       siga siendo futuro en el momento del write.
    //   - pairingAttempts < MAX: no hubo un 5º intento concurrente que bloqueara.
    //   - pairingLockedUntil null o pasado: no hay bloqueo activo.
    //
    // Si cualquiera de estas condiciones falló, count=0 → no se concede la vinculación.
    const { token, tokenHash } = generateDeviceToken();

    const { count } = await db.displayDevice.updateMany({
      where: {
        id: device.id,
        active: false,
        pairingCodeHash: codeHash,
        AND: [
          { pairingExpiresAt: device.pairingExpiresAt }, // ancla al valor exacto leído
          { pairingExpiresAt: { gt: now } },              // debe seguir siendo futuro
        ],
        pairingAttempts: { lt: MAX_PAIRING_ATTEMPTS },
        OR: [
          { pairingLockedUntil: null },
          { pairingLockedUntil: { lte: now } },
        ],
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
      // Otra petición concurrente consumió el código, o una condición de seguridad
      // se incumplió en el momento del write (expiración, bloqueo, regeneración).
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
