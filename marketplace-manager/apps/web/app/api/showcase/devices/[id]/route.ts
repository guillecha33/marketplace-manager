/**
 * DELETE /api/showcase/devices/[id]  → revocar dispositivo (eliminar)
 * PATCH  /api/showcase/devices/[id]  → actualizar nombre o estado del dispositivo
 *
 * SEGURIDAD: cuando active=false se limpian atómicamente todos los datos de emparejamiento
 * pendientes. Esto evita que alguien con un código vigente vincule un dispositivo ya revocado.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { generateDeviceToken } from "@/lib/display-auth";
import { z } from "zod";

const patchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  active: z.boolean().optional(),
});

export async function DELETE(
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

  await db.displayDevice.delete({ where: { id } });
  return NextResponse.json({ success: true });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { id } = await params;
    const data = patchSchema.parse(await request.json());

    const device = await db.displayDevice.findUnique({ where: { id } });
    if (!device) {
      return NextResponse.json({ error: "Dispositivo no encontrado" }, { status: 404 });
    }

    // Cuando se revoca (active = false):
    //   1. Se limpian los datos de emparejamiento pendiente (código, intentos, bloqueo).
    //   2. Se rota el tokenHash a un valor nuevo y aleatorio.
    //      El TV Box aún tiene la cookie con el token antiguo, pero su SHA-256
    //      ya no coincide con el tokenHash en BD. Incluso si un admin hace
    //      PATCH { active: true } después sin pasar por el flujo de pairing,
    //      el TV Box no podrá autenticarse hasta completar un nuevo pairing.
    // tokenHash es @unique y non-nullable en el modelo — se rota, no se pone a null.
    const updateData: Parameters<typeof db.displayDevice.update>[0]["data"] =
      data.active === false
        ? {
            ...data,
            tokenHash: generateDeviceToken().tokenHash, // Rotar para invalidar cookie antigua
            pairingCodeHash: null,
            pairingExpiresAt: null,
            pairingAttempts: 0,
            pairingLockedUntil: null,
          }
        : data;

    const updated = await db.displayDevice.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        active: true,
        lastSeenAt: true,
        presentationId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al actualizar dispositivo:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al actualizar dispositivo" }, { status: 500 });
  }
}
