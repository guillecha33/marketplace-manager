import { z } from "zod";

export const COLUMN_MAP: Record<string, string[]> = {
  sku: ["sku", "SKU", "codigo", "code", "Código"],
  title: ["title", "titulo", "Título", "nombre", "name", "producto", "descripcion_corta"],
  price: ["price", "precio", "Precio", "costo", "importe"],
  category: ["category", "categoria", "Categoría"],
  description: ["description", "descripcion", "Descripción", "detalle"],
  stock: ["stock", "existencia", "cantidad", "inventory"],
  salePrice: ["sale_price", "precio_oferta", "precio_descuento", "oferta"],
};

export function findColumn(headers: string[], candidates: string[]): string | undefined {
  return headers.find((h) => candidates.some((c) => c.toLowerCase() === h.toLowerCase()));
}

export function mapRow(
  raw: Record<string, string>,
  headers: string[]
): Record<string, string | undefined> {
  const result: Record<string, string | undefined> = {};
  for (const [field, candidates] of Object.entries(COLUMN_MAP)) {
    const col = findColumn(headers, candidates);
    result[field] = col ? raw[col] : undefined;
  }
  return result;
}

export const rowSchema = z.object({
  sku: z.string().min(1),
  title: z.string().min(1),
  price: z.string().refine((v) => !isNaN(parseFloat(v)) && parseFloat(v) > 0, {
    message: "price debe ser mayor a 0",
  }),
  stock: z
    .string()
    .optional()
    .refine((v) => v === undefined || v === "" || (!isNaN(parseInt(v)) && parseInt(v) >= 0), {
      message: "stock debe ser >= 0",
    }),
});

export function normalizeRow(validated: z.infer<typeof rowSchema>, mapped: Record<string, string | undefined>) {
  return {
    sku: validated.sku.trim(),
    title: validated.title.trim(),
    description: mapped.description?.trim() || "",
    price: parseFloat(validated.price),
    salePrice: mapped.salePrice ? parseFloat(mapped.salePrice) : null,
    category: mapped.category?.trim() || "General",
    status: "ACTIVE",
    stock: mapped.stock ? parseInt(mapped.stock) : 0,
  };
}
