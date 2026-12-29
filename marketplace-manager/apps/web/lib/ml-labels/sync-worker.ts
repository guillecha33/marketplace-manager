/**
 * Worker de sincronización ML Labels.
 *
 * Consulta ventas y envíos de las 4 cuentas ML cada ejecución.
 * Detecta etiquetas disponibles y descarga automáticamente si autoDownload=true.
 */
import { db } from "@/lib/db";
import { getValidAccessToken, getAccountSellerId } from "./token-manager";
import {
  searchOrders,
  getShipment,
  downloadLabel,
  isPdfValid,
  type MlOrder,
} from "./ml-api-client";
import { getStorageDriver } from "@/lib/storage";
// getStorageDriver() usa el driver por defecto (sin parámetros)

interface SyncResult {
  accountId: string;
  slot: number;
  ordersFound: number;
  ordersNew: number;
  ordersUpdated: number;
  labelsDownloaded: number;
  errors: string[];
}

/**
 * Ejecuta sincronización para todas las cuentas activas.
 */
export async function syncAllAccounts(): Promise<SyncResult[]> {
  const accounts = await db.mercadoLibreAccount.findMany({
    where: { status: "connected" },
    select: { id: true, slot: true, autoDownload: true, autoPrint: true },
  });

  const results: SyncResult[] = [];

  for (const account of accounts) {
    const result = await syncAccount(account.id, account.slot, account.autoDownload, account.autoPrint);
    results.push(result);
  }

  return results;
}

/**
 * Sincroniza una cuenta individual.
 */
async function syncAccount(
  accountId: string,
  slot: number,
  autoDownload: boolean,
  autoPrint: boolean
): Promise<SyncResult> {
  const result: SyncResult = {
    accountId,
    slot,
    ordersFound: 0,
    ordersNew: 0,
    ordersUpdated: 0,
    labelsDownloaded: 0,
    errors: [],
  };

  // Crear registro de sync run
  const syncRun = await db.mlSyncRun.create({
    data: { accountId, status: "running" },
  });

  try {
    const accessToken = await getValidAccessToken(accountId);
    if (!accessToken) {
      result.errors.push("No valid access token");
      await completeSyncRun(syncRun.id, result, "failed");
      return result;
    }

    const sellerId = await getAccountSellerId(accountId);
    if (!sellerId) {
      result.errors.push("No seller ID");
      await completeSyncRun(syncRun.id, result, "failed");
      return result;
    }

    // Consultar órdenes de hoy y próximos días
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    // Buscar órdenes de los últimos 3 días (cubre "hoy" + despachos próximos)
    const dateFrom = new Date(todayStart);
    dateFrom.setDate(dateFrom.getDate() - 3);

    let offset = 0;
    const limit = 50;
    let hasMore = true;

    while (hasMore) {
      const ordersResult = await searchOrders(accessToken, sellerId, {
        dateFrom: dateFrom.toISOString(),
        dateTo: now.toISOString(),
        limit,
        offset,
      });

      result.ordersFound += ordersResult.results.length;

      for (const mlOrder of ordersResult.results) {
        try {
          await processOrder(accountId, mlOrder, accessToken, autoDownload, autoPrint, result);
        } catch (err) {
          result.errors.push(`Order ${mlOrder.id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      hasMore = ordersResult.paging.total > offset + limit;
      offset += limit;
    }

    // Actualizar lastSyncAt
    await db.mercadoLibreAccount.update({
      where: { id: accountId },
      data: { lastSyncAt: new Date() },
    });

    await completeSyncRun(syncRun.id, result, "completed");
  } catch (err) {
    result.errors.push(err instanceof Error ? err.message : String(err));
    await completeSyncRun(syncRun.id, result, "failed");
  }

  return result;
}

/**
 * Procesa una orden individual: upsert + consultar envío + descargar etiqueta.
 */
async function processOrder(
  accountId: string,
  mlOrder: MlOrder,
  accessToken: string,
  autoDownload: boolean,
  autoPrint: boolean,
  result: SyncResult
) {
  const itemsSummary = JSON.stringify(
    mlOrder.order_items.map((item) => ({
      title: item.item.title,
      quantity: item.quantity,
      unitPrice: item.unit_price,
    }))
  );

  // Upsert orden
  const existing = await db.mlOrder.findUnique({
    where: {
      accountId_mlOrderId: {
        accountId,
        mlOrderId: BigInt(mlOrder.id),
      },
    },
  });

  let orderId: string;

  if (!existing) {
    const created = await db.mlOrder.create({
      data: {
        accountId,
        mlOrderId: BigInt(mlOrder.id),
        mlPackId: mlOrder.pack_id ? BigInt(mlOrder.pack_id) : null,
        status: mlOrder.status,
        buyerNickname: mlOrder.buyer?.nickname || "",
        totalAmount: mlOrder.total_amount || 0,
        currencyId: mlOrder.currency_id || "MXN",
        mlShipmentId: mlOrder.shipping?.id ? BigInt(mlOrder.shipping.id) : null,
        mlDateCreated: new Date(mlOrder.date_created),
        mlDateClosed: mlOrder.date_closed ? new Date(mlOrder.date_closed) : null,
        mlLastUpdated: mlOrder.last_updated ? new Date(mlOrder.last_updated) : null,
        itemsSummary,
      },
    });
    orderId = created.id;
    result.ordersNew++;
  } else {
    // Actualizar si cambió
    await db.mlOrder.update({
      where: { id: existing.id },
      data: {
        status: mlOrder.status,
        mlLastUpdated: mlOrder.last_updated ? new Date(mlOrder.last_updated) : null,
        itemsSummary,
      },
    });
    orderId = existing.id;
    result.ordersUpdated++;
  }

  // Consultar envío si existe
  const shipmentId = mlOrder.shipping?.id;
  if (!shipmentId) return;

  try {
    const shipment = await getShipment(accessToken, shipmentId);
    const labelAvailable = shipment.status !== "pending" && shipment.status !== "cancelled";

    await db.mlOrder.update({
      where: { id: orderId },
      data: {
        mlShipmentId: BigInt(shipment.id),
        shipmentStatus: shipment.status,
        shippingMode: shipment.shipping_mode || null,
        trackingNumber: shipment.tracking_number || null,
        logisticType: shipment.logistic_type || null,
        labelAvailable,
      },
    });

    // Descargar etiqueta si disponible y autoDownload activo
    if (labelAvailable && autoDownload) {
      const alreadyDownloaded = await db.mlLabel.findUnique({
        where: {
          accountId_mlShipmentId: {
            accountId,
            mlShipmentId: BigInt(shipment.id),
          },
        },
      });

      if (!alreadyDownloaded) {
        await downloadAndStoreLabel(
          accountId,
          orderId,
          shipment.id,
          accessToken,
          autoPrint,
          result
        );
      }
    }
  } catch (err) {
    // No bloquear por error en un envío individual
    result.errors.push(`Shipment ${shipmentId}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Descarga y almacena una etiqueta PDF.
 */
async function downloadAndStoreLabel(
  accountId: string,
  orderId: string,
  mlShipmentId: number,
  accessToken: string,
  autoPrint: boolean,
  result: SyncResult
) {
  try {
    const pdfBuffer = await downloadLabel(accessToken, [mlShipmentId]);

    if (!isPdfValid(pdfBuffer)) {
      result.errors.push(`Label ${mlShipmentId}: PDF inválido`);
      return;
    }

    // Almacenar en storage
    const driver = getStorageDriver();
    const uploaded = await driver.upload({
      buffer: pdfBuffer,
      productId: `ml-label-${mlShipmentId}`,
      filename: `label-${mlShipmentId}.pdf`,
      mimeType: "application/pdf",
      order: 0,
    });

    // Crear registro de etiqueta
    const label = await db.mlLabel.create({
      data: {
        accountId,
        orderId,
        mlShipmentId: BigInt(mlShipmentId),
        format: "pdf",
        originalKey: uploaded.key,
        originalProvider: uploaded.provider,
        originalSizeBytes: pdfBuffer.length,
        originalValid: true,
        status: "downloaded",
      },
    });

    // Actualizar orden
    await db.mlOrder.update({
      where: { id: orderId },
      data: { labelDownloaded: true },
    });

    result.labelsDownloaded++;

    // Crear print job si autoPrint (solo si no existe uno ya para esta etiqueta)
    if (autoPrint) {
      const existingJob = await db.mlPrintJob.findFirst({
        where: { labelId: label.id },
      });
      if (!existingJob) {
        await db.mlPrintJob.create({
          data: {
            accountId,
            labelId: label.id,
            status: "pending",
          },
        });
      }
    }
  } catch (err) {
    result.errors.push(`Label download ${mlShipmentId}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function completeSyncRun(
  syncRunId: string,
  result: SyncResult,
  status: "completed" | "failed"
) {
  await db.mlSyncRun.update({
    where: { id: syncRunId },
    data: {
      completedAt: new Date(),
      ordersFound: result.ordersFound,
      ordersNew: result.ordersNew,
      ordersUpdated: result.ordersUpdated,
      labelsDownloaded: result.labelsDownloaded,
      errors: result.errors.length,
      errorDetails: JSON.stringify(result.errors),
      status,
    },
  });
}
