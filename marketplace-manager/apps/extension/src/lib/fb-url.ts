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

export function isDuplicate(
  existing: { productId: string; fbUrl?: string }[],
  productId: string,
  fbUrl: string
): boolean {
  return existing.some((r) => r.productId === productId && r.fbUrl === fbUrl);
}
