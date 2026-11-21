import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSyncKey } from "@/lib/api-auth";
import { z } from "zod";

const syncStockSchema = z.object({
  stock: z.number().int().min(0),
  active: z.boolean(),
});

/**
 * PATCH /api/products/[id]/sync-stock
 * Recibe actualización de stock desde Disfraces Mary.
 * Autenticado con X-Sync-Key (no NextAuth — es un endpoint interno de máquina a máquina).
 * Idempotente: usa X-Idempotency-Key para evitar doble procesamiento.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = requireSyncKey(request);
  if (authError) return authError;

  const { id } = await params;
  const idempotencyKey = request.headers.get("x-idempotency-key");

  // Verificar idempotencia: si ya procesamos este evento, responder OK sin repetir
  if (idempotencyKey) {
    const alreadyProcessed = await db.syncQueue.findFirst({
      where: { operation: "dm_stock_sync", payload: idempotencyKey, status: "DONE" },
    });
    if (alreadyProcessed) {
      return NextResponse.json({ skipped: true, reason: "already_processed" });
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON inválido" }, { status: 400 });
  }

  const parsed = syncStockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.errors }, { status: 400 });
  }

  const { stock, active } = parsed.data;

  const product = await db.product.findUnique({ where: { id } });
  if (!product) {
    return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
  }

  // Regla: pausedByAdmin en DM no puede ser revertido por una actualización de stock.
  // Si el producto estaba PAUSED o SOLD por el admin, no se reactiva automáticamente.
  const newStatus: string = (() => {
    if (!active) {
      // DM indica que debe estar inactivo
      return product.status === "ACTIVE" ? "OUT_OF_STOCK" : product.status;
    }
    // DM indica que puede estar activo — solo reactivar si estaba OUT_OF_STOCK
    // No reactivar si estaba PAUSED o SOLD (decisión del admin de Publicador)
    if (product.status === "OUT_OF_STOCK") return "ACTIVE";
    return product.status;
  })();

  await db.product.update({
    where: { id },
    data: { stock, status: newStatus },
  });

  // Registrar el evento procesado para garantizar idempotencia en llamadas futuras
  if (idempotencyKey) {
    await db.syncQueue.create({
      data: {
        productId: id,
        operation: "dm_stock_sync",
        payload: idempotencyKey,
        status: "DONE",
        attempts: 1,
        doneAt: new Date(),
      },
    });
  }

  return NextResponse.json({ updated: true, stock, status: newStatus });
}
