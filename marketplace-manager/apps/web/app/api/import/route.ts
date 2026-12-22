import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import Papa from "papaparse";
import { z } from "zod";

const COLUMN_MAP: Record<string, string[]> = {
  sku: ["sku", "SKU", "codigo", "code", "Código"],
  title: ["title", "titulo", "Título", "nombre", "name", "producto", "descripcion_corta"],
  price: ["price", "precio", "Precio", "costo", "importe"],
  category: ["category", "categoria", "Categoría"],
  description: ["description", "descripcion", "Descripción", "detalle"],
  stock: ["stock", "existencia", "cantidad", "inventory"],
  salePrice: ["sale_price", "precio_oferta", "precio_descuento", "oferta"],
};

function findColumn(headers: string[], candidates: string[]): string | undefined {
  return headers.find((h) => candidates.some((c) => c.toLowerCase() === h.toLowerCase()));
}

function mapRow(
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

const rowSchema = z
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

interface ImportError {
  row: number;
  sku: string | null;
  reason: string;
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No se envió archivo" }, { status: 400 });
    }

    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
    });

    if (parsed.data.length === 0) {
      return NextResponse.json({ error: "El archivo CSV está vacío" }, { status: 400 });
    }

    const headers = parsed.meta.fields ?? [];
    const results = { imported: 0, updated: 0, errors: [] as ImportError[] };

    for (let i = 0; i < parsed.data.length; i++) {
      const rowNum = i + 2; // fila 1 = encabezados
      const raw = parsed.data[i];
      const mapped = mapRow(raw, headers);
      const sku = mapped.sku?.trim() || null;

      const validation = rowSchema.safeParse(mapped);
      if (!validation.success) {
        results.errors.push({
          row: rowNum,
          sku,
          reason: validation.error.errors.map((e) => e.message).join("; "),
        });
        continue;
      }

      const data = {
        sku: validation.data.sku.trim(),
        title: validation.data.title.trim(),
        description: mapped.description?.trim() || "",
        price: parseFloat(validation.data.price),
        salePrice:
          validation.data.salePrice && validation.data.salePrice !== ""
            ? parseFloat(validation.data.salePrice)
            : null,
        category: mapped.category?.trim() || "General",
        status: "ACTIVE",
        stock: mapped.stock ? parseInt(mapped.stock) : 0,
      };

      try {
        const existing = await db.product.findUnique({ where: { sku: data.sku } });
        if (existing) {
          await db.product.update({ where: { sku: data.sku }, data });
          results.updated++;
        } else {
          await db.product.create({ data });
          results.imported++;
        }
      } catch (err) {
        results.errors.push({
          row: rowNum,
          sku,
          reason: err instanceof Error ? err.message : "Error de base de datos",
        });
      }
    }

    return NextResponse.json(results);
  } catch (error) {
    console.error("Error importing CSV:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al importar CSV" }, { status: 500 });
  }
}
