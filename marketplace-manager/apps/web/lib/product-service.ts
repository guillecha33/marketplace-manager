// apps/web/lib/product-service.ts
/**
 * Servicio central de creación de productos.
 * Usado por todos los adaptadores: Web, Telegram (futuro), WhatsApp (futuro).
 * No depende de Next.js ni de HTTP — solo de Prisma y lógica de negocio.
 */
import { db } from "@/lib/db";
import { z } from "zod";

// ─── Esquema de entrada ────────────────────────────────────────────────────────

export const quickProductSchema = z.object({
  title: z.string().min(1, "El nombre es requerido"),
  audience: z.enum(["baby", "child", "adult"]).default("adult"),
  sizes: z.array(z.string()).min(1, "Selecciona al menos una talla"),
  /** 0 = precio pendiente → fuerza DRAFT */
  price: z.number().min(0, "El precio no puede ser negativo"),
  stock: z.number().int().min(0).default(1),
  condition: z.enum(["new", "used"]).default("new"),
  description: z.string().optional().default(""),
  tags: z.string().optional().default(""),
  /** SKU sugerido por el cliente; si ya existe se añade sufijo numérico */
  sku: z.string().optional(),
  category: z.string().default("Disfraces"),
  status: z.enum(["ACTIVE", "DRAFT"]).default("DRAFT"),
  season: z.string().optional().default("General"),
});

export type QuickProductInput = z.input<typeof quickProductSchema>;

export interface CreateProductResult {
  productId: string;
  sku: string;
  title: string;
  variantIds: string[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const AUDIENCE_LABEL: Record<string, string> = {
  baby: "Bebé",
  child: "Niño",
  adult: "Adulto",
};

function buildSku(title: string, description: string, category: string, seasonOverride?: string): string {
  const word =
    title
      .split(/[\s|,\-\/]+/)
      .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, ""))
      .find((w) => w.length >= 3 && !/^\d+$/.test(w)) ?? category;

  let season = seasonOverride ?? "General";
  if (!seasonOverride || seasonOverride === "General") {
    const text = (title + " " + description).toLowerCase();
    if (["halloween", "terror", "muertos", "catrina"].some((k) => text.includes(k))) season = "Halloween";
    else if (["navidad", "navideño", "christmas"].some((k) => text.includes(k))) season = "Navidad";
    else if (text.includes("carnaval")) season = "Carnaval";
    else if (text.includes("primavera")) season = "Primavera";
    else if (text.includes("verano")) season = "Verano";
  }

  return `${word}-${season}-${new Date().getFullYear()}`;
}

async function uniqueSku(base: string): Promise<string> {
  let sku = base;
  let n = 1;
  while (await db.product.findUnique({ where: { sku } })) {
    sku = `${base}-${n++}`;
  }
  return sku;
}

/** Normaliza el nombre de una temporada: trim + primera letra en mayúscula de cada palabra. */
export function normalizeSeason(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ") || "General";
}

// ─── Servicio principal ────────────────────────────────────────────────────────

export async function createQuickProduct(input: QuickProductInput): Promise<CreateProductResult> {
  const data = quickProductSchema.parse(input);

  const audienceLabel = AUDIENCE_LABEL[data.audience] ?? "Adulto";

  // Usar SKU sugerido por el cliente o generarlo desde el título
  const skuBase = data.sku ?? buildSku(data.title, data.description ?? "", data.category, data.season);
  const sku = await uniqueSku(skuBase);

  // Precio 0 = pendiente → siempre DRAFT
  const finalStatus = data.price === 0 ? "DRAFT" : data.status;

  const product = await db.product.create({
    data: {
      sku,
      title: data.title,
      description: data.description ?? "",
      price: data.price,
      category: data.category,
      status: finalStatus,
      stock: data.stock,
      condition: data.condition ?? "new",
      tags: data.tags ?? "",
      season: normalizeSeason(data.season ?? "General"),
    },
  });

  // Sincronizar con la tienda — Transactional Outbox
  // Intento inmediato + evento persistente como respaldo
  try {
    const { pushToStore } = await import("@/lib/store-sync");
    const result = await pushToStore(product.id);
    if (!result.success) {
      // Push falló — crear evento persistente para retry via cron
      const { enqueueSync } = await import("@/lib/sync-events");
      await enqueueSync(product.id, "push", "manager");
    }
  } catch {
    // Error total — crear evento persistente para retry via cron
    try {
      const { enqueueSync } = await import("@/lib/sync-events");
      await enqueueSync(product.id, "push", "manager");
    } catch { /* no bloquear la creación del producto */ }
  }

  // Crear variantes: una por talla × audiencia
  const variantIds: string[] = [];
  for (const size of data.sizes) {
    const variant = await db.productVariant.create({
      data: {
        productId: product.id,
        size: `${size} (${audienceLabel})`,
        stock: data.stock,
        sku: `${sku}-${size}`,
      },
    });
    variantIds.push(variant.id);
  }

  return { productId: product.id, sku, title: product.title, variantIds };
}

function isPublicUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("/")) return false; // ruta relativa
  try {
    const u = new URL(url);
    return u.hostname !== "localhost" && u.hostname !== "127.0.0.1";
  } catch {
    return false;
  }
}

export async function attachImageToProduct(
  productId: string,
  url: string,
  order: number,
  isCover: boolean
): Promise<string> {
  const img = await db.productImage.create({
    data: { productId, url, order, isCover },
  });

  // Si es la imagen de portada, sincronizar con Disfraces Mary
  // Solo se sincronizan URLs públicas (https://...) — no rutas locales /uploads/
  if (isCover || order === 0) {
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { disfracesMaryCopyId: true, images: { orderBy: { order: "asc" }, select: { url: true } } },
    });
    if (product?.disfracesMaryCopyId) {
      const { syncUpdateProduct } = await import("@/lib/disfraces-mary-sync");
      const allUrls = product.images.map((i) => i.url);
      const publicUrls = allUrls.filter(isPublicUrl);
      if (publicUrls.length > 0) {
        await syncUpdateProduct(productId, product.disfracesMaryCopyId, { images: publicUrls });
      }
    }
  }

  return img.id;
}
