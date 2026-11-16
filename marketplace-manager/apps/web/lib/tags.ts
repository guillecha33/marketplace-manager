/**
 * Helpers de etiquetas y SKU para el web (espeja la lógica de apps/extension/src/lib/sku.ts).
 */

const SEASONS: { keywords: string[]; label: string }[] = [
  { keywords: ["halloween", "terror", "muertos", "catrina"], label: "Halloween" },
  { keywords: ["navidad", "navideño", "christmas"], label: "Navidad" },
  { keywords: ["carnaval"], label: "Carnaval" },
  { keywords: ["primavera"], label: "Primavera" },
  { keywords: ["verano"], label: "Verano" },
];

export function detectSeason(text: string): string {
  const lower = text.toLowerCase();
  for (const { keywords, label } of SEASONS) {
    if (keywords.some((k) => lower.includes(k))) return label;
  }
  return "General";
}

/**
 * Genera una vista previa del SKU (sin verificar unicidad).
 * @param seasonOverride Si se pasa, se usa en lugar de la detección automática.
 */
export function buildSkuPreview(
  title: string,
  description: string,
  category: string,
  seasonOverride?: string
): string {
  const word =
    title
      .split(/[\s|,\-\/]+/)
      .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, ""))
      .find((w) => w.length >= 3 && !/^\d+$/.test(w)) ?? category;

  const season =
    seasonOverride && seasonOverride !== "General"
      ? seasonOverride
      : detectSeason(title + " " + description);

  return `${word}-${season}-${new Date().getFullYear()}`;
}

/**
 * Genera etiquetas a partir del título, categoría, público y tallas.
 */
export function generateTags(
  title: string,
  category: string,
  audience: string,
  sizes: string[],
  extraTags: string[] = ["Disfraces Mary", "Mazatlán"]
): string[] {
  const words = title
    .split(/[\s|,\-\/🌟✨🎭🎉🚀📦📲💰📏⭐🎪🎨]+/)
    .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, "").trim())
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  const audienceTag: Record<string, string> = {
    baby: "Bebé",
    child: "Niño",
    adult: "Adulto",
  };
  const audTag = audienceTag[audience] ?? audience;
  const sizeTags = sizes.filter((s) => s !== "Única").slice(0, 3);

  const tags = [...extraTags, category, audTag, ...sizeTags, ...words].filter(Boolean);
  return [...new Set(tags)].slice(0, 20);
}
