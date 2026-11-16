/**
 * Valida que una URL sea de Facebook Marketplace o de un grupo de Facebook.
 * No hace peticiones de red — solo parsea la URL.
 */
export function isValidFbUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname;
    if (host !== "www.facebook.com" && host !== "facebook.com") return false;
    return (
      parsed.pathname.includes("/marketplace/item/") ||
      parsed.pathname.includes("/groups/")
    );
  } catch {
    return false;
  }
}

/**
 * Verifica que la URL no exista ya en la lista de resultados para el mismo productId.
 */
export function isDuplicate(
  existing: { productId: string; fbUrl?: string }[],
  productId: string,
  fbUrl: string
): boolean {
  return existing.some((r) => r.productId === productId && r.fbUrl === fbUrl);
}
