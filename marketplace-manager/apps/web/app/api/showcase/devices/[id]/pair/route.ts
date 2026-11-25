/**
 * POST /api/showcase/devices/[id]/pair
 * Genera un código de vinculación de 8 dígitos para el dispositivo.
 *
 * Seguridad:
 * - Solo el admin puede generar códigos.
 * - El código se almacena hasheado (SHA-256) — nunca en texto plano en BD.
 * - Expira en 10 minutos.
 * - Solo se puede generar un código activo a la vez (sobreescribe el anterior).
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { generatePairingCode } from "@/lib/display-auth";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const { id } = await params;
  const device = await db.displayDevice.findUnique({ where: { id } });
  if (!device) {
    return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
  }

  const { code, codeHash, expiresAt } = generatePairingCode();

  // Resetear contadores de intentos al generar un código nuevo.
  // Permite al admin desbloquear un dispositivo sin esperar la expiración.
  await db.displayDevice.update({
    where: { id },
    data: {
      pairingCodeHash: codeHash,
      pairingExpiresAt: expiresAt,
      pairingAttempts: 0,
      pairingLockedUntil: null,
    },
  });

  // El código en texto plano se devuelve aquí y solo aquí — para mostrarlo al admin.
  // Nunca se vuelve a exponer: la validación usa el hash almacenado.
  return NextResponse.json({
    code,
    expiresAt,
    deviceId: id,
    deviceName: device.name,
  });
}
