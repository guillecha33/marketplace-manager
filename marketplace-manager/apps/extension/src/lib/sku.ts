export interface ProductLike {
  title: string;
  description: string;
  category: string;
}

const SEASONS: { keywords: string[]; label: string }[] = [
  { keywords: ["halloween", "muertos", "catrina"], label: "Halloween" },
  { keywords: ["navidad", "navideño"], label: "Navidad" },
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

export function generateFbSku(product: ProductLike, year = new Date().getFullYear()): string {
  const word =
    product.title
      .split(/[\s|,\-\/]+/)
      .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, ""))
      .find((w) => w.length >= 3 && !/^\d+$/.test(w)) ?? product.category;

  const season = detectSeason(product.title + " " + product.description);
  return `${word}-${season}-${year}`;
}

export function generateTags(
  title: string,
  category: string,
  extraTags: string[] = ["Disfraces Mary", "Mazatlán"]
): string[] {
  const words = title
    .split(/[\s|,\-\/🌟✨🎭🎉🚀📦📲💰📏⭐🎪🎨]+/)
    .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, "").trim())
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  const tags = [...extraTags, category, ...words].filter(Boolean) as string[];
  return [...new Set(tags)].slice(0, 20);
}
