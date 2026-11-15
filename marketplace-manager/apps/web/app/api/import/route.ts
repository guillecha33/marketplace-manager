import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

interface CSVRow {
  sku?: string;
  title?: string;
  description?: string;
  price?: string;
  salePrice?: string;
  category?: string;
  status?: string;
  stock?: string;
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No se envió archivo" }, { status: 400 });
    }

    const text = await file.text();
    const lines = text.split("\n").filter((line) => line.trim());

    if (lines.length < 2) {
      return NextResponse.json({ error: "El archivo CSV está vacío" }, { status: 400 });
    }

    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/"/g, ""));
    const rows: CSVRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(",").map((v) => v.trim().replace(/"/g, ""));
      const row: CSVRow = {};
      headers.forEach((header, index) => {
        (row as Record<string, string>)[header] = values[index] || "";
      });
      rows.push(row);
    }

    const results = { created: 0, updated: 0, errors: [] as string[] };

    for (const row of rows) {
      try {
        if (!row.sku || !row.title || !row.price) {
          results.errors.push(`Fila sin SKU, título o precio: ${JSON.stringify(row)}`);
          continue;
        }

        const data = {
          sku: row.sku,
          title: row.title,
          description: row.description || "",
          price: parseFloat(row.price),
          salePrice: row.salePrice ? parseFloat(row.salePrice) : null,
          category: row.category || "General",
          status: (row.status as string) || "ACTIVE",
          stock: row.stock ? parseInt(row.stock) : 0,
        };

        const existing = await db.product.findUnique({ where: { sku: data.sku } });

        if (existing) {
          await db.product.update({ where: { sku: data.sku }, data });
          results.updated++;
        } else {
          await db.product.create({ data });
          results.created++;
        }
      } catch (err) {
        results.errors.push(`Error en fila ${row.sku}: ${err}`);
      }
    }

    return NextResponse.json(results);
  } catch (error) {
    console.error("Error importing CSV:", error);
    return NextResponse.json({ error: "Error al importar CSV" }, { status: 500 });
  }
}
