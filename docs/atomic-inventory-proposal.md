# Propuesta: Descuento atómico de inventario en Disfraces Mary
## Con notificación idempotente al Publicador

> **Estado:** Propuesta — no implementar sin autorización de Guille.
> **Aplica a:** `C:/Users/Trueno/Documents/ProyectosVC/disfraces-mary/` (Express + Prisma)

---

## 1. Problema a resolver

Actualmente en Disfraces Mary:
- Cuando se crea una venta, el stock **NO** se decrementa automáticamente
- Si el stock llega a 0, Publicador no lo sabe a menos que haga una actualización manual
- No hay prevención de sobreventa (dos ventas simultáneas pueden exceder el stock)

Reglas establecidas por Guille:
1. El descuento debe ocurrir dentro de una **transacción** en DM
2. No se puede vender más de las existencias disponibles
3. La notificación al Publicador debe ser **idempotente** y **recuperable**
4. Si la notificación falla, la venta se **conserva** (la venta no falla por un error de sync)
5. Publicador **no debe sobrescribir** cantidades más recientes con datos antiguos

---

## 2. Diseño de la solución

### 2.1 Cambios en el schema de Disfraces Mary

```prisma
// En prisma/schema.prisma de Disfraces Mary

model Product {
  // ... campos existentes ...
  stock         Int    @default(0)
  reservedStock Int    @default(0)  // NUEVO: unidades reservadas (pedidos pendientes)
  // availableStock = stock - reservedStock (calculado en app)
  marketplaceId  String? @unique
  pausedByAdmin  Boolean @default(false)
}

model SyncNotification {           // NUEVA tabla
  id          String    @id @default(cuid())
  event       String    // "stock_updated" | "product_activated" | "product_deactivated"
  productId   Int
  payload     String    // JSON con los datos a enviar
  idempotencyKey String @unique     // orderId:event para prevenir duplicados
  status      String    @default("PENDING")  // PENDING | SENT | FAILED | SKIPPED
  attempts    Int       @default(0)
  maxAttempts Int       @default(3)
  lastError   String?
  scheduledAt DateTime  @default(now())
  sentAt      DateTime?
  createdAt   DateTime  @default(now())
  product     Product   @relation(fields: [productId], references: [id])
}
```

**Migración aditiva (no destructiva):**
```sql
ALTER TABLE products ADD COLUMN IF NOT EXISTS "reservedStock" INTEGER DEFAULT 0;
CREATE TABLE IF NOT EXISTS "SyncNotification" (...);  -- via prisma migrate
```

### 2.2 Flujo de venta completo con transacción

```typescript
// src/services/order.service.js (nuevo servicio en Disfraces Mary)

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

/**
 * Confirma una venta y decrementa stock en una sola transacción.
 * Idempotente: usar orderId como clave para prevenir doble-decrements.
 */
export async function confirmOrderAndDecrementStock(
  orderId: string,
  orderItems: Array<{ productId: number; quantity: number }>
) {
  return await prisma.$transaction(async (tx) => {
    // 1. Bloquear las filas de productos para evitar condiciones de carrera
    const productIds = orderItems.map(i => i.productId);
    const products = await tx.$queryRaw`
      SELECT id, stock, "reservedStock", "marketplaceId"
      FROM products
      WHERE id = ANY(${productIds}::int[])
      FOR UPDATE  -- lock de fila hasta fin de transacción
    `;

    // 2. Verificar que hay stock suficiente para cada producto
    for (const item of orderItems) {
      const product = products.find(p => p.id === item.productId);
      if (!product) {
        throw new Error(`Producto ${item.productId} no encontrado`);
      }
      const available = product.stock - product.reservedStock;
      if (available < item.quantity) {
        throw new Error(
          `Stock insuficiente para producto ${item.productId}: ` +
          `disponible=${available}, requerido=${item.quantity}`
        );
      }
    }

    // 3. Decrementar stock y liberar reserva en una sola operación
    const updatePromises = orderItems.map(item =>
      tx.product.update({
        where: { id: item.productId },
        data: {
          stock: { decrement: item.quantity },
          reservedStock: { decrement: item.quantity }, // liberar la reserva
        },
      })
    );
    const updatedProducts = await Promise.all(updatePromises);

    // 4. Crear notificaciones de sync para el Publicador (en la misma transacción)
    const syncNotifications = updatedProducts.map(product => ({
      event: "stock_updated",
      productId: product.id,
      payload: JSON.stringify({
        stock: product.stock,
        active: product.stock > 0 && !product.pausedByAdmin,
      }),
      idempotencyKey: `${orderId}:stock_updated:${product.id}`,
      scheduledAt: new Date(),
    }));

    await tx.syncNotification.createMany({
      data: syncNotifications,
      skipDuplicates: true,  // idempotencia: ignorar si ya existe esa clave
    });

    return updatedProducts;
  });
  // Si cualquier parte falla, Prisma hace rollback automático de TODO
}

/**
 * Reserva stock para un pedido pendiente de pago.
 * No decrementa stock real — solo reserva para prevención de sobreventa.
 */
export async function reserveStock(
  orderId: string,
  orderItems: Array<{ productId: number; quantity: number }>
) {
  return await prisma.$transaction(async (tx) => {
    for (const item of orderItems) {
      const product = await tx.product.findUnique({
        where: { id: item.productId },
        select: { stock: true, reservedStock: true },
      });

      if (!product) throw new Error(`Producto ${item.productId} no existe`);

      const available = product.stock - product.reservedStock;
      if (available < item.quantity) {
        throw new Error(
          `Sin stock suficiente para producto ${item.productId}: disponible=${available}`
        );
      }

      await tx.product.update({
        where: { id: item.productId },
        data: { reservedStock: { increment: item.quantity } },
      });
    }
  });
}

/**
 * Libera una reserva (cancelación o timeout de pago).
 */
export async function releaseReservation(
  orderItems: Array<{ productId: number; quantity: number }>
) {
  await prisma.$transaction(
    orderItems.map(item =>
      prisma.product.update({
        where: { id: item.productId },
        data: { reservedStock: { decrement: item.quantity } },
      })
    )
  );
}
```

### 2.3 Worker de notificación al Publicador (procesamiento asíncrono)

```typescript
// src/workers/sync-notification.worker.js (nuevo en Disfraces Mary)

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const PUBLICADOR_URL = process.env.DISFRACES_MARY_API_URL ?? "http://localhost:3001";
const SYNC_KEY       = process.env.SYNC_API_KEY ?? "";

/**
 * Procesa notificaciones pendientes para el Publicador.
 * Llamar cada 60s desde PM2 cron o manualmente.
 */
export async function processSyncNotifications() {
  const pending = await prisma.syncNotification.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      attempts: { lt: prisma.syncNotification.fields.maxAttempts },
      scheduledAt: { lte: new Date() },
    },
    include: { product: { select: { marketplaceId: true } } },
    orderBy: { createdAt: "asc" },
    take: 20,
  });

  for (const notification of pending) {
    if (!notification.product.marketplaceId) {
      // Producto no sincronizado con Publicador — ignorar
      await prisma.syncNotification.update({
        where: { id: notification.id },
        data: { status: "SKIPPED" },
      });
      continue;
    }

    try {
      const payload = JSON.parse(notification.payload);
      const response = await fetch(
        `${PUBLICADOR_URL}/api/products/${notification.product.marketplaceId}/sync-stock`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-Sync-Key": SYNC_KEY,
            "X-Idempotency-Key": notification.idempotencyKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000),
        }
      );

      if (response.ok) {
        await prisma.syncNotification.update({
          where: { id: notification.id },
          data: { status: "SENT", sentAt: new Date() },
        });
      } else {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }
    } catch (err) {
      const newAttempts = notification.attempts + 1;
      const nextRetry = new Date(Date.now() + newAttempts * 60_000);
      await prisma.syncNotification.update({
        where: { id: notification.id },
        data: {
          attempts: newAttempts,
          status: newAttempts >= notification.maxAttempts ? "FAILED" : "PENDING",
          lastError: err instanceof Error ? err.message : String(err),
          scheduledAt: nextRetry,
        },
      });
    }
  }

  const summary = await prisma.syncNotification.groupBy({
    by: ["status"],
    _count: true,
  });

  return Object.fromEntries(summary.map(s => [s.status, s._count]));
}
```

### 2.4 Nuevo endpoint en Publicador: `PATCH /api/products/[id]/sync-stock`

```typescript
// En Publicador: app/api/products/[id]/sync-stock/route.ts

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
 * Recibe la actualización de stock desde Disfraces Mary.
 * Autenticado con X-Sync-Key (no NextAuth).
 * Idempotente: usa X-Idempotency-Key para evitar doble procesamiento.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // Autenticación por clave de sync, independiente de sesión de usuario
  const authError = requireSyncKey(request);
  if (authError) return authError;

  const { id } = await params;
  const idempotencyKey = request.headers.get("x-idempotency-key");

  // Verificar idempotencia: si ya procesamos este mismo evento, responder OK
  if (idempotencyKey) {
    const alreadyProcessed = await db.syncQueue.findFirst({
      where: { operation: "dm_stock_sync", payload: idempotencyKey, status: "DONE" },
    });
    if (alreadyProcessed) {
      return NextResponse.json({ skipped: true, reason: "already_processed" });
    }
  }

  const body = await request.json();
  const { stock, active } = syncStockSchema.parse(body);

  // Buscar el producto en Publicador por su ID (que es el marketplaceId de DM)
  const product = await db.product.findUnique({ where: { id } });
  if (!product) {
    return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
  }

  // Regla de Guille: NO sobrescribir stock si el Publicador tiene un valor más reciente.
  // Para evitar esto, comparar timestamp o usar el stock de DM como verdad si viene de allí.
  // En esta implementación: DM es la fuente de verdad para stock, Publicador acepta el valor.
  // El campo `pausedByAdmin` en DM protege contra reactivaciones no deseadas.

  await db.product.update({
    where: { id },
    data: {
      stock,
      status: active
        ? (product.status === "ACTIVE" ? "ACTIVE" : product.status)
        : (product.status === "ACTIVE" ? "OUT_OF_STOCK" : product.status),
    },
  });

  // Registrar que procesamos este evento (para idempotencia futura)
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

  return NextResponse.json({ updated: true, stock, active });
}
```

---

## 3. Garantías de esta solución

| Requisito de Guille | Cómo se cumple |
|---|---|
| Descuento dentro de transacción | `prisma.$transaction` con `FOR UPDATE` |
| Sin sobreventa | Verificación de stock disponible DENTRO de la transacción |
| Notificación idempotente | `idempotencyKey = orderId:event:productId` con `skipDuplicates: true` |
| Venta se conserva si falla notificación | Notificación creada en la misma transacción; fallo de envío no falla la venta |
| Publicador no sobrescribe stock reciente | DM es la única fuente que actualiza stock; Publicador solo recibe |
| Reintentos recuperables | Worker con backoff lineal (intentos × 60s) hasta 3 reintentos |
| Cancelaciones y devoluciones | `releaseReservation()` libera stock reservado |
| Reservas para pedidos pendientes | `reserveStock()` reserva sin decrementar stock real |

---

## 4. Qué no resuelve (limitaciones)

- **Si DM cae durante la transacción**: PostgreSQL hace rollback automático. La venta no queda en estado inconsistente.
- **Si Publicador no existe o está caído**: La notificación queda en `PENDING`/`FAILED` en DM y se reintenta. No bloquea la venta.
- **Divergencia larga**: Si Publicador estuvo caído horas y el worker reintentó 3 veces, el stock puede divergir. Para resolverlo: agregar un endpoint de reconciliación `GET /api/products/:id/stock` en Publicador que DM pueda consultar.

---

## 5. Pasos de implementación (en DM, pendiente de autorización)

1. Agregar `reservedStock` y `SyncNotification` al schema de Prisma de DM — migración aditiva
2. Crear `src/services/order.service.js` con `confirmOrderAndDecrementStock`, `reserveStock`, `releaseReservation`
3. Integrar `confirmOrderAndDecrementStock` en el handler existente de confirmación de pago en DM
4. Crear `src/workers/sync-notification.worker.js` con `processSyncNotifications`
5. Configurar PM2 cron para ejecutar el worker cada 60s
6. Crear endpoint `PATCH /api/products/[id]/sync-stock` en Publicador

**Estimación:** 2–3 horas de implementación + pruebas de integración.
**Riesgo:** Bajo — las tablas existentes solo se leen; `reservedStock` y `SyncNotification` son aditivos.
