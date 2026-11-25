/**
 * GET  /api/showcase/devices  → listar dispositivos vinculados
 * POST /api/showcase/devices  → crear entrada de dispositivo (pre-vinculación)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { generateDeviceToken } from "@/lib/display-auth";
import { getOrCreatePresentation } from "@/lib/showcase-db";
import { z } from "zod";

const createDeviceSchema = z.object({
  name: z.string().min(1).max(100),
});

export async function GET(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const devices = await db.displayDevice.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      active: true,
      lastSeenAt: true,
      presentationId: true,
      createdAt: true,
      updatedAt: true,
      // No exponer tokenHash ni pairingCodeHash
    },
  });

  return NextResponse.json(devices);
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const { name } = createDeviceSchema.parse(body);

    const presentation = await getOrCreatePresentation();
    const { tokenHash } = generateDeviceToken();

    // El dispositivo se crea inactivo. Se activa al completar el pairing.
    const device = await db.displayDevice.create({
      data: {
        name,
        tokenHash,
        active: false,
        presentationId: presentation.id,
      },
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

    return NextResponse.json(device, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear dispositivo:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear dispositivo" }, { status: 500 });
  }
}
