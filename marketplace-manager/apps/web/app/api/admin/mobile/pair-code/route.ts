/**
 * POST /api/admin/mobile/pair-code
 * ADMIN genera un código de emparejamiento de 8 dígitos para vincular un dispositivo móvil.
 *
 * Solo ADMIN puede generar códigos.
 * Invalida códigos anteriores no usados del mismo admin antes de generar uno nuevo.
 * El código solo se devuelve aquí — nunca se almacena en texto plano en BD.
 *
 * Respuestas:
 *   201 { code, expiresAt, deviceName } → código generado con éxito
 *   401                                 → no autenticado
 *   403                                 → no es ADMIN
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { generatePairingCode } from "@/lib/mobile-auth";
import { z } from "zod";

const schema = z.object({
  deviceName: z.string().min(1).max(100).trim().default("Dispositivo móvil"),
});

export async function POST(request: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;

  const authErr = requireRole(session, "ADMIN");
  if (authErr) return authErr;

  const body = await request.json().catch(() => ({}));
  const { deviceName } = schema.parse(body);

  const { code, codeHash, expiresAt } = generatePairingCode();
  const userId = (session.user as { id?: string }).id ?? "";

  // Invalidar códigos anteriores no usados de este admin
  await db.mobilePairCode.deleteMany({
    where: {
      createdById: userId,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

  await db.mobilePairCode.create({
    data: {
      codeHash,
      expiresAt,
      deviceName,
      createdById: userId,
    },
  });

  return NextResponse.json(
    {
      code, // Solo se devuelve aquí — no se almacena en texto plano en BD
      expiresAt,
      deviceName,
    },
    { status: 201 }
  );
}
