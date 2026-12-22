import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import Papa from "papaparse";
import { mapRow, rowSchema, normalizeRow } from "@/lib/csv-import";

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

      const data = normalizeRow(validation.data, mapped);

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
