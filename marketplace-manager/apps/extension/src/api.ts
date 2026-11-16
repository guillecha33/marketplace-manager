import type { Product, Draft, Group, Listing } from "./types";

const BASE = "http://localhost:3000";

export async function fetchProducts(): Promise<Product[]> {
  const res = await fetch(`${BASE}/api/products`);
  if (!res.ok) throw new Error("No se pudo conectar con Marketplace Manager");
  return res.json() as Promise<Product[]>;
}

export async function fetchProductById(id: string): Promise<Product> {
  const res = await fetch(`${BASE}/api/products/${id}`);
  if (!res.ok) throw new Error("Error al cargar producto");
  return res.json() as Promise<Product>;
}

export async function fetchDrafts(): Promise<Draft[]> {
  const res = await fetch(`${BASE}/api/drafts`);
  if (!res.ok) throw new Error("Error al cargar borradores");
  return res.json() as Promise<Draft[]>;
}

export async function fetchGroups(): Promise<Group[]> {
  const res = await fetch(`${BASE}/api/groups`);
  if (!res.ok) throw new Error("Error al cargar grupos");
  return res.json() as Promise<Group[]>;
}

export async function checkServerAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/api/products`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchListings(): Promise<Listing[]> {
  const res = await fetch(`${BASE}/api/listings`);
  if (!res.ok) throw new Error("Error al cargar historial de publicaciones");
  return res.json() as Promise<Listing[]>;
}

export async function confirmListing(data: {
  productId: string;
  draftId?: string;
  fbUrl: string;
  groupId?: string;
}): Promise<void> {
  const res = await fetch(`${BASE}/api/listings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId: data.productId,
      draftId: data.draftId,
      fbUrl: data.fbUrl,
      status: "PUBLISHED",
    }),
  });
  if (!res.ok) throw new Error("Error al confirmar publicación");

  if (data.groupId) {
    const listing = (await res.json()) as { id: string };
    await fetch(`${BASE}/api/listings/${listing.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: data.groupId }),
    });
  }
}
