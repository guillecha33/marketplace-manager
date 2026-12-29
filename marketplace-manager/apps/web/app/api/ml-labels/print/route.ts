/**
 * GET /api/ml-labels/print — Genera PDF combinado de etiquetas para impresión.
 * Query params:
 *   ids=id1,id2,id3  — IDs de etiquetas a combinar
 *   all=true         — Todas las etiquetas descargadas (ignora ids)
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession, requireAnyRole } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { getDriverForProvider } from "@/lib/storage";
import { PDFDocument } from "pdf-lib";
import type { Session } from "next-auth";

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session instanceof Response) return session;
  const authError = requireAnyRole(session as Session, ["ADMIN", "CATALOG_MANAGER"]);
  if (authError) return authError;

  const { searchParams } = req.nextUrl;
  const idsParam = searchParams.get("ids");
  const all = searchParams.get("all") === "true";

  let labels;
  if (all) {
    labels = await db.mlLabel.findMany({
      where: { originalKey: { not: null }, status: "downloaded" },
      orderBy: { downloadedAt: "desc" },
      take: 50,
    });
  } else if (idsParam) {
    const ids = idsParam.split(",").filter(Boolean);
    if (ids.length === 0) {
      return NextResponse.json({ error: "No se proporcionaron IDs" }, { status: 400 });
    }
    labels = await db.mlLabel.findMany({
      where: { id: { in: ids }, originalKey: { not: null } },
    });
  } else {
    return NextResponse.json({ error: "Proporciona ids o all=true" }, { status: 400 });
  }

  if (labels.length === 0) {
    return NextResponse.json({ error: "No hay etiquetas disponibles" }, { status: 404 });
  }

  try {
    const mergedPdf = await PDFDocument.create();

    for (const label of labels) {
      if (!label.originalKey) continue;
      try {
        const driver = getDriverForProvider(label.originalProvider || null);
        const buffer = await driver.read(label.originalKey);
        const sourcePdf = await PDFDocument.load(buffer);
        const pages = await mergedPdf.copyPages(sourcePdf, sourcePdf.getPageIndices());
        for (const page of pages) {
          mergedPdf.addPage(page);
        }
      } catch (err) {
        console.error(`[ml-labels/print] Error leyendo etiqueta ${label.id}:`, err);
      }
    }

    if (mergedPdf.getPageCount() === 0) {
      return NextResponse.json({ error: "No se pudo leer ningún PDF" }, { status: 500 });
    }

    const pdfBytes = await mergedPdf.save();

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="etiquetas-ml-${labels.length}.pdf"`,
        "Cache-Control": "private, no-cache",
      },
    });
  } catch (err) {
    console.error("[ml-labels/print] Error combinando PDFs:", err);
    return NextResponse.json({ error: "Error al generar PDF" }, { status: 500 });
  }
}
