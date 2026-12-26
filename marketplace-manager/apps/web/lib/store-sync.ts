/**
 * Sincronización bidireccional Tienda (disfracesmary.com) ↔ Manager.
 *
 * Tienda = Express + Prisma + PostgreSQL en localhost:3000
 * Manager = Next.js + Prisma + PostgreSQL (esta app)
 *
 * Estrategia:
 *   - Pull: GET http://localhost:3000/api/products (público, sin auth)
 *   - Push: POST/PUT http://localhost:3000/api/admin/products (JWT Bearer)
 *   - Vínculo: Product.disfracesMaryCopyId (Int?) = id de la tienda
 */
import { db } from "@/lib/db";
import { notifySyncError } from "@/lib/notifications";

const STORE_API = process.env.DISFRACES_MARY_STORE_URL?.replace(/\/$/, "") || "http://localhost:3000";
const STORE_JWT = process.env.DISFRACES_MARY_JWT || "";
const STORE_PUBLIC_URL = "https://www.disfracesmary.com";
const TIMEOUT_MS = 15_000;

// ─── Tipos de la tienda ──────────────────────────────────────────────────────

interface StoreProduct {
  id: number;
  name: string;
  description: string;
  price: number;        // Int (pesos)
  season: string;
  category: string;
  images: string;       // JSON string array: ["/uploads/x.webp"]
  sizes: string;        // JSON string object: {"M":{"stock":5,"price":500}}
  stock: number;
  active: boolean;
  discountPct: number;
  tags: string;         // JSON string array: ["halloween","adulto"]
  condition: "NUEVO" | "SEMINUEVO";
  slug: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PullResult {
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  conflicts: { storeId: number; name: string; reason: string }[];
}

export interface PushResult {
  success: boolean;
  storeId?: number;
  error?: string;
}

export interface SyncStatus {
  lastPullAt: string | null;
  lastPushAt: string | null;
  totalSynced: number;
  pendingSync: number;
  recentErrors: number;
  totalLogs: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function storeHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(STORE_JWT ? { Authorization: `Bearer ${STORE_JWT}` } : {}),
  };
}

/** Parsea campo JSON de la tienda (string → valor). Retorna fallback si falla. */
function parseJsonField<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Convierte condición de tienda a manager */
function conditionToManager(c: string): string {
  return c === "SEMINUEVO" ? "used" : "new";
}

/** Convierte condición de manager a tienda */
function conditionToStore(c: string): "NUEVO" | "SEMINUEVO" {
  return c === "used" ? "SEMINUEVO" : "NUEVO";
}

/** Genera un SKU a partir del nombre de la tienda */
function generateSku(name: string, storeId: number): string {
  const base = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  return `DM-${base}-${storeId}`;
}

/** Convierte imágenes de la tienda a URLs completas */
function storeImageToUrl(path: string): string {
  if (path.startsWith("http")) return path;
  return `${STORE_PUBLIC_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

// ─── Log helper ──────────────────────────────────────────────────────────────

async function logSync(
  direction: string,
  operation: string,
  productId: string | null,
  storeId: number | null,
  details: string = ""
): Promise<void> {
  try {
    await db.syncLog.create({
      data: {
        direction,
        operation,
        productId,
        storeId,
        details,
      },
    });
    // Notificación automática de errores de sync
    if (operation === "error") {
      notifySyncError(`${direction}: ${details.slice(0, 200)}`).catch(() => {});
    }
  } catch (err) {
    console.error("[store-sync] Failed to write SyncLog:", err);
  }
}

// ─── PULL: Tienda → Manager ─────────────────────────────────────────────────

export async function pullFromStore(): Promise<PullResult> {
  const result: PullResult = { created: 0, updated: 0, skipped: 0, errors: 0, conflicts: [] };

  // 1. Obtener productos de la tienda
  let storeProducts: StoreProduct[];
  try {
    const res = await fetchWithTimeout(`${STORE_API}/api/products`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    }
    const data = await res.json();
    storeProducts = Array.isArray(data) ? data : data.products ?? data.data ?? [];
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logSync("store_to_manager", "error", null, null, JSON.stringify({ error: msg }));
    throw new Error(`No se pudo conectar con la tienda: ${msg}`);
  }

  // 2. Obtener todos los productos del Manager que ya tienen link
  const linkedProducts = await db.product.findMany({
    where: { disfracesMaryCopyId: { not: null } },
    select: { id: true, disfracesMaryCopyId: true, title: true, updatedAt: true },
  });
  const linkedByStoreId = new Map(
    linkedProducts.map((p) => [p.disfracesMaryCopyId!, p])
  );

  // 3. Procesar cada producto de la tienda
  for (const sp of storeProducts) {
    try {
      const existing = linkedByStoreId.get(sp.id);

      if (existing) {
        // Ya vinculado → actualizar si cambió
        const changes = await updateManagerProduct(existing.id, sp);
        if (changes) {
          result.updated++;
          await logSync("store_to_manager", "update", existing.id, sp.id, changes);
        } else {
          result.skipped++;
          await logSync("store_to_manager", "skip", existing.id, sp.id, "Sin cambios");
        }
      } else {
        // No vinculado → intentar match por nombre
        const nameMatch = await db.product.findFirst({
          where: {
            title: sp.name,
            disfracesMaryCopyId: null,
            deletedAt: null,
          },
          select: { id: true },
        });

        if (nameMatch) {
          // Match por nombre — vincular y actualizar
          await db.product.update({
            where: { id: nameMatch.id },
            data: { disfracesMaryCopyId: sp.id },
          });
          const changes = await updateManagerProduct(nameMatch.id, sp);
          result.updated++;
          await logSync("store_to_manager", "update", nameMatch.id, sp.id,
            JSON.stringify({ matched: "name", ...(changes ? { changes } : {}) }));
        } else {
          // Sin match → crear nuevo
          const newProduct = await createManagerProduct(sp);
          result.created++;
          await logSync("store_to_manager", "create", newProduct.id, sp.id, "");
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      result.errors++;
      result.conflicts.push({ storeId: sp.id, name: sp.name, reason: msg });
      await logSync("store_to_manager", "error", null, sp.id, JSON.stringify({ error: msg }));
    }
  }

  return result;
}

/** Crea un producto en el Manager a partir de datos de la tienda */
async function createManagerProduct(sp: StoreProduct) {
  const images = parseJsonField<string[]>(sp.images, []);
  const sizes = parseJsonField<Record<string, { stock?: number; price?: number }>>(sp.sizes, {});
  const tags = parseJsonField<string[]>(sp.tags, []);
  const salePrice = sp.discountPct > 0 ? sp.price * (1 - sp.discountPct / 100) : null;

  const product = await db.product.create({
    data: {
      title: sp.name,
      description: sp.description || "",
      price: sp.price,
      salePrice,
      category: sp.category || "general",
      season: sp.season || "",
      condition: conditionToManager(sp.condition),
      stock: sp.stock,
      status: sp.active ? "ACTIVE" : "PAUSED",
      tags: tags.join(","),
      sku: generateSku(sp.name, sp.id),
      disfracesMaryCopyId: sp.id,
      images: {
        create: images.map((img, idx) => ({
          url: storeImageToUrl(img),
          order: idx,
          isCover: idx === 0,
        })),
      },
      variants: {
        create: Object.entries(sizes).map(([size, data]) => ({
          size,
          stock: data.stock ?? 0,
        })),
      },
    },
  });

  return product;
}

/** Actualiza un producto del Manager con datos de la tienda. Retorna JSON de cambios o null si no hubo. */
async function updateManagerProduct(managerId: string, sp: StoreProduct): Promise<string | null> {
  const current = await db.product.findUnique({
    where: { id: managerId },
    include: { images: true, variants: true },
  });
  if (!current) return null;

  const tags = parseJsonField<string[]>(sp.tags, []);
  const salePrice = sp.discountPct > 0 ? sp.price * (1 - sp.discountPct / 100) : null;
  const newStatus = sp.active ? "ACTIVE" : "PAUSED";
  const newCondition = conditionToManager(sp.condition);

  // Detectar cambios
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (current.title !== sp.name) changes.title = { from: current.title, to: sp.name };
  if (current.description !== (sp.description || "")) changes.description = { from: current.description, to: sp.description };
  if (current.price !== sp.price) changes.price = { from: current.price, to: sp.price };
  if (current.salePrice !== salePrice) changes.salePrice = { from: current.salePrice, to: salePrice };
  if (current.category !== (sp.category || "general")) changes.category = { from: current.category, to: sp.category };
  if (current.season !== (sp.season || "")) changes.season = { from: current.season, to: sp.season };
  if (current.condition !== newCondition) changes.condition = { from: current.condition, to: newCondition };
  if (current.stock !== sp.stock) changes.stock = { from: current.stock, to: sp.stock };
  if (current.status !== newStatus && !current.deletedAt) changes.status = { from: current.status, to: newStatus };
  if (current.tags !== tags.join(",")) changes.tags = { from: current.tags, to: tags.join(",") };

  if (Object.keys(changes).length === 0) return null;

  // Aplicar cambios
  await db.product.update({
    where: { id: managerId },
    data: {
      title: sp.name,
      description: sp.description || "",
      price: sp.price,
      salePrice,
      category: sp.category || "general",
      season: sp.season || "",
      condition: newCondition,
      stock: sp.stock,
      ...(current.deletedAt ? {} : { status: newStatus }),
      tags: tags.join(","),
    },
  });

  // Actualizar imágenes si cambiaron
  const storeImages = parseJsonField<string[]>(sp.images, []);
  const currentUrls = current.images.map((i) => i.url).sort();
  const newUrls = storeImages.map(storeImageToUrl).sort();
  if (JSON.stringify(currentUrls) !== JSON.stringify(newUrls)) {
    // Eliminar imágenes existentes que son de la tienda (referenciadas, no locales)
    const storeImageIds = current.images
      .filter((i) => i.url.includes("disfracesmary.com") || (!i.key && !i.provider))
      .map((i) => i.id);
    if (storeImageIds.length > 0) {
      await db.productImage.deleteMany({ where: { id: { in: storeImageIds } } });
    }
    // Crear nuevas
    const maxOrder = current.images
      .filter((i) => !storeImageIds.includes(i.id))
      .reduce((max, i) => Math.max(max, i.order), -1);
    await db.productImage.createMany({
      data: storeImages.map((img, idx) => ({
        productId: managerId,
        url: storeImageToUrl(img),
        order: maxOrder + 1 + idx,
        isCover: current.images.length === 0 && idx === 0,
      })),
    });
    changes.images = { from: currentUrls.length, to: newUrls.length };
  }

  return JSON.stringify(changes);
}

// ─── PUSH: Manager → Tienda ─────────────────────────────────────────────────

export async function pushToStore(productId: string): Promise<PushResult> {
  if (!STORE_JWT) {
    return { success: false, error: "DISFRACES_MARY_JWT no configurado" };
  }

  const product = await db.product.findUnique({
    where: { id: productId },
    include: { images: true, variants: true },
  });

  if (!product) {
    return { success: false, error: "Producto no encontrado" };
  }

  // Mapear campos Manager → Tienda
  const tags = product.tags ? product.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];
  const images = product.images
    .sort((a, b) => a.order - b.order)
    .map((i) => i.url);

  // Construir sizes a partir de variants
  const sizes: Record<string, { stock: number; price: number }> = {};
  for (const v of product.variants) {
    if (v.size) {
      sizes[v.size] = { stock: v.stock, price: Math.round(product.price) };
    }
  }

  // Calcular discountPct
  let discountPct = 0;
  if (product.salePrice && product.salePrice < product.price && product.price > 0) {
    discountPct = Math.round((1 - product.salePrice / product.price) * 100);
  }

  const storePayload = {
    name: product.title,
    description: product.description,
    price: Math.round(product.price),
    season: product.season,
    category: product.category,
    images: JSON.stringify(images),
    sizes: JSON.stringify(sizes),
    stock: product.stock,
    active: product.status === "ACTIVE" && !product.deletedAt,
    discountPct,
    tags: JSON.stringify(tags),
    condition: conditionToStore(product.condition),
  };

  try {
    if (product.disfracesMaryCopyId) {
      // Actualizar en la tienda
      const res = await fetchWithTimeout(
        `${STORE_API}/api/admin/products/${product.disfracesMaryCopyId}`,
        {
          method: "PUT",
          headers: storeHeaders(),
          body: JSON.stringify(storePayload),
        }
      );

      if (!res.ok) {
        const text = await res.text();
        const error = `HTTP ${res.status}: ${text}`;
        await logSync("manager_to_store", "error", productId, product.disfracesMaryCopyId, JSON.stringify({ error }));
        return { success: false, storeId: product.disfracesMaryCopyId, error };
      }

      await logSync("manager_to_store", "update", productId, product.disfracesMaryCopyId, JSON.stringify(storePayload));
      return { success: true, storeId: product.disfracesMaryCopyId };
    } else {
      // Crear en la tienda
      const res = await fetchWithTimeout(`${STORE_API}/api/admin/products`, {
        method: "POST",
        headers: storeHeaders(),
        body: JSON.stringify(storePayload),
      });

      if (!res.ok) {
        const text = await res.text();
        const error = `HTTP ${res.status}: ${text}`;
        await logSync("manager_to_store", "error", productId, null, JSON.stringify({ error }));
        return { success: false, error };
      }

      const data = await res.json();
      const storeId = data.id ?? data.product?.id;
      if (storeId) {
        await db.product.update({
          where: { id: productId },
          data: { disfracesMaryCopyId: storeId },
        });
      }

      await logSync("manager_to_store", "create", productId, storeId, "");
      return { success: true, storeId };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logSync("manager_to_store", "error", productId, product.disfracesMaryCopyId, JSON.stringify({ error: msg }));
    return { success: false, error: msg };
  }
}

// ─── Push all unsynced ───────────────────────────────────────────────────────

export async function pushAllUnsynced(): Promise<{
  pushed: number;
  errors: number;
  details: PushResult[];
}> {
  const unsynced = await db.product.findMany({
    where: { disfracesMaryCopyId: null, deletedAt: null },
    select: { id: true },
  });

  const details: PushResult[] = [];
  let pushed = 0;
  let errors = 0;

  for (const p of unsynced) {
    const result = await pushToStore(p.id);
    details.push(result);
    if (result.success) pushed++;
    else errors++;
  }

  return { pushed, errors, details };
}

// ─── Status ──────────────────────────────────────────────────────────────────

export async function getSyncStatus(): Promise<SyncStatus> {
  const [lastPull, lastPush, totalSynced, pendingSync, recentErrors, totalLogs] =
    await Promise.all([
      db.syncLog.findFirst({
        where: { direction: "store_to_manager" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
      db.syncLog.findFirst({
        where: { direction: "manager_to_store" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
      db.product.count({ where: { disfracesMaryCopyId: { not: null } } }),
      db.product.count({ where: { disfracesMaryCopyId: null, deletedAt: null } }),
      db.syncLog.count({
        where: {
          operation: "error",
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      db.syncLog.count(),
    ]);

  return {
    lastPullAt: lastPull?.createdAt.toISOString() ?? null,
    lastPushAt: lastPush?.createdAt.toISOString() ?? null,
    totalSynced,
    pendingSync,
    recentErrors,
    totalLogs,
  };
}
