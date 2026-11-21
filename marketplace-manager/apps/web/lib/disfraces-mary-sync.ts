/**
 * Sincroniza productos con el backend de Disfraces Mary.
 * Se activa automáticamente al crear/actualizar productos en el marketplace.
 * Requiere DISFRACES_MARY_API_URL y DISFRACES_MARY_SYNC_KEY en las variables de entorno.
 */

const DM_API = process.env.DISFRACES_MARY_API_URL;
const DM_KEY = process.env.DISFRACES_MARY_SYNC_KEY;

function isConfigured(): boolean {
  return Boolean(DM_API && DM_KEY);
}

function dmHeaders() {
  return {
    "Content-Type": "application/json",
    "X-Sync-Key": DM_KEY!,
  };
}

export interface DmSyncProductInput {
  name: string;
  description?: string;
  price: number;
  category?: string;
  tags?: string[];
  images?: string[];
  sizes?: string[];
  stock?: number;
}

/** Crea un producto en Disfraces Mary. Retorna el ID asignado o null si falla/no configurado. */
export async function syncCreateProduct(input: DmSyncProductInput): Promise<number | null> {
  if (!isConfigured()) return null;
  try {
    const res = await fetch(`${DM_API}/api/sync/product`, {
      method: "POST",
      headers: dmHeaders(),
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      console.error("[DM sync] create failed:", res.status, await res.text());
      return null;
    }
    const data = await res.json();
    return data.id ?? null;
  } catch (err) {
    console.error("[DM sync] create error:", err instanceof Error ? err.message : err);
    return null;
  }
}

export interface DmSyncUpdateInput {
  active?: boolean;
  stock?: number;
  images?: string[];
}

/** Actualiza estado/stock/imágenes de un producto en Disfraces Mary. */
export async function syncUpdateProduct(dmId: number, input: DmSyncUpdateInput): Promise<boolean> {
  if (!isConfigured()) return false;
  try {
    const res = await fetch(`${DM_API}/api/sync/product/${dmId}`, {
      method: "PATCH",
      headers: dmHeaders(),
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      console.error("[DM sync] update failed:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error("[DM sync] update error:", err instanceof Error ? err.message : err);
    return false;
  }
}
