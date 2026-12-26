import { z } from "zod";
import { normalizeSeason } from "@/lib/product-service";

export const COLUMN_MAP: Record<string, string[]> = {
  sku: ["sku", "SKU", "codigo", "code", "Código"],
  title: ["title", "titulo", "Título", "nombre", "name", "producto", "descripcion_corta"],
  price: ["price", "precio", "Precio", "costo", "importe"],
  category: ["category", "categoria", "Categoría"],
  description: ["description", "descripcion", "Descripción", "detalle"],
  stock: ["stock", "existencia", "cantidad", "inventory"],
  salePrice: ["sale_price", "precio_oferta", "precio_descuento", "oferta"],
  costPrice: ["cost_price", "costo_adquisicion", "costo_producto", "cost", "precio_costo"],
  season: ["season", "temporada", "Temporada"],
  condition: ["condition", "condicion", "condición", "Condición", "estado_producto"],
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

export const rowSchema = z
  .object({
    sku: z.string().min(1),
    title: z.string().min(1),
    price: z.string().refine((v) => !isNaN(parseFloat(v)) && parseFloat(v) > 0, {
      message: "price debe ser mayor a 0",
    }),
    salePrice: z
      .string()
      .optional()
      .refine(
        (v) => v === undefined || v === "" || (!isNaN(parseFloat(v)) && parseFloat(v) > 0),
        { message: "salePrice debe ser un número positivo" }
      ),
    stock: z
      .string()
      .optional()
      .refine((v) => v === undefined || v === "" || (!isNaN(parseInt(v)) && parseInt(v) >= 0), {
        message: "stock debe ser >= 0",
      }),
  })
  .superRefine((data, ctx) => {
    if (data.salePrice && data.salePrice !== "") {
      const sp = parseFloat(data.salePrice);
      const p = parseFloat(data.price);
      if (!isNaN(sp) && !isNaN(p) && sp >= p) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["salePrice"],
          message: "salePrice debe ser menor al precio regular",
        });
      }
    }
  });

export function normalizeRow(
  validated: z.infer<typeof rowSchema>,
  mapped: Record<string, string | undefined>
) {
  const salePriceRaw = validated.salePrice;
  return {
    sku: validated.sku.trim(),
    title: validated.title.trim(),
    description: mapped.description?.trim() || "",
    price: parseFloat(validated.price),
    salePrice: salePriceRaw && salePriceRaw !== "" ? parseFloat(salePriceRaw) : null,
    costPrice: mapped.costPrice && mapped.costPrice.trim() !== "" && !isNaN(parseFloat(mapped.costPrice))
      ? parseFloat(mapped.costPrice)
      : null,
    category: mapped.category?.trim() || "General",
    season: normalizeSeason(mapped.season?.trim() ?? ""),
    status: "ACTIVE",
    stock: validated.stock && validated.stock !== "" ? parseInt(validated.stock) : 0,
    condition: (mapped.condition?.trim().toLowerCase() === "used" ||
      mapped.condition?.trim().toLowerCase() === "usado")
      ? "used" as const
      : "new" as const,
  };
}
