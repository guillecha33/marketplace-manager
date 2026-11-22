/**
 * Cliente HTTP para Marketplace Manager.
 *
 * Todas las peticiones usan credentials: "include" para que el navegador
 * envíe automáticamente las cookies de sesión de NextAuth y, si el servidor
 * está detrás de Cloudflare Access, el token CF_Authorization.
 *
 * El usuario debe haber iniciado sesión en la pestaña del navegador antes de
 * usar la extensión — la extensión reutiliza esa sesión existente.
 */

import { getApiBase } from "./lib/config";
import type { Product, Draft, Group, Listing } from "./types";

// ── Errores ────────────────────────────────────────────────────────────────────

export class AuthError extends Error {
  constructor(message = "Sesión expirada o no autenticado") {
    super(message);
    this.name = "AuthError";
  }
}

export class ServerUnavailableError extends Error {
  constructor(url: string) {
    super(`No se pudo conectar con el servidor: ${url}`);
    this.name = "ServerUnavailableError";
  }
}

// ── Helper de fetch ────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const base = await getApiBase();
  const url = `${base}${path}`;

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: "include",
      signal: init?.signal ?? AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ServerUnavailableError(url);
  }

  if (res.status === 401 || res.status === 403) {
    throw new AuthError();
  }

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`Error ${res.status}: ${text}`);
  }

  return res.json() as Promise<T>;
}

// ── Estado de autenticación ────────────────────────────────────────────────────

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

/**
 * Verifica el estado de la conexión y autenticación.
 *
 * Returns:
 *   - { available: false }                         → servidor no alcanzable
 *   - { available: true, authenticated: false }    → servidor ok, no autenticado
 *   - { available: true, authenticated: true, user } → listo para usar
 */
export async function checkConnection(): Promise<
  | { available: false }
  | { available: true; authenticated: false; loginUrl: string }
  | { available: true; authenticated: true; user: SessionUser }
> {
  const base = await getApiBase();

  let res: Response;
  try {
    res = await fetch(`${base}/api/auth/session`, {
      credentials: "include",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    return { available: false };
  }

  // 302/403 de Cloudflare Access o servidor no disponible
  if (res.status === 403 || !res.ok) {
    return { available: false };
  }

  const data = (await res.json().catch(() => null)) as
    | { user?: SessionUser }
    | null;

  if (!data?.user) {
    return { available: true, authenticated: false, loginUrl: `${base}/login` };
  }

  return { available: true, authenticated: true, user: data.user };
}

// ── Recursos ───────────────────────────────────────────────────────────────────

export async function fetchProducts(): Promise<Product[]> {
  return apiFetch<Product[]>("/api/products");
}

export async function fetchProductById(id: string): Promise<Product> {
  return apiFetch<Product>(`/api/products/${id}`);
}

export async function fetchDrafts(): Promise<Draft[]> {
  return apiFetch<Draft[]>("/api/drafts");
}

export async function fetchGroups(): Promise<Group[]> {
  return apiFetch<Group[]>("/api/groups");
}

export async function fetchListings(): Promise<Listing[]> {
  return apiFetch<Listing[]>("/api/listings");
}

export async function confirmListing(data: {
  productId: string;
  draftId?: string;
  fbUrl: string;
  groupId?: string;
}): Promise<void> {
  const listing = await apiFetch<{ id: string }>("/api/listings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId: data.productId,
      draftId: data.draftId,
      fbUrl: data.fbUrl,
      status: "PUBLISHED",
    }),
  });

  if (data.groupId) {
    await apiFetch<unknown>(`/api/listings/${listing.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: data.groupId }),
    });
  }
}
