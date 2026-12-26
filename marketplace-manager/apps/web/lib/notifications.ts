/**
 * Helper para crear notificaciones desde el backend.
 * Usado por workers, APIs y jobs.
 */
import { db } from "@/lib/db";

export async function createNotification(opts: {
  userId?: string | null;
  type?: "info" | "warning" | "error" | "success";
  title: string;
  message?: string;
  link?: string;
}) {
  return db.notification.create({
    data: {
      userId: opts.userId ?? null,
      type: opts.type ?? "info",
      title: opts.title,
      message: opts.message ?? "",
      link: opts.link ?? "",
    },
  });
}

/** Crear notificación de stock bajo para un producto */
export async function notifyLowStock(productId: string, productTitle: string, stock: number) {
  return createNotification({
    type: stock === 0 ? "error" : "warning",
    title: stock === 0 ? `Agotado: ${productTitle}` : `Stock bajo: ${productTitle}`,
    message: stock === 0 ? "Este producto no tiene existencias" : `Solo quedan ${stock} unidades`,
    link: `/catalog/${productId}`,
  });
}

/** Crear notificación de sync fallida */
export async function notifySyncError(details: string) {
  return createNotification({
    type: "error",
    title: "Error de sincronización",
    message: details,
    link: "/sync",
  });
}
