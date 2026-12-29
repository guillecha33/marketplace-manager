/**
 * Preprocesa un PDF de etiqueta ML para impresión optimizada.
 *
 * Layout: 2 etiquetas por hoja Carta en orientación vertical.
 * Cada etiqueta se escala para llenar su mitad de la hoja respetando márgenes.
 * SumatraPDF imprime este PDF a escala 100% (sin ajustes adicionales).
 */
import { PDFDocument } from "pdf-lib";

const LETTER_WIDTH = 612;   // 8.5 in × 72 pts
const LETTER_HEIGHT = 792;  // 11 in × 72 pts
const MARGIN = 8;           // Margen mínimo (pts) — la impresora agrega su propio margen
const GAP = 4;              // Espacio entre las dos etiquetas (pts)

/**
 * Toma un PDF de etiqueta(s) y produce un PDF con 2 etiquetas por página Carta.
 */
export async function layoutForPrint(pdfBytes: Buffer): Promise<Buffer> {
  const source = await PDFDocument.load(pdfBytes);
  const pages = source.getPages();

  if (pages.length === 0) {
    return pdfBytes;
  }

  const output = await PDFDocument.create();

  // Área disponible para cada etiqueta
  const slotWidth = LETTER_WIDTH - 2 * MARGIN;
  const slotHeight = (LETTER_HEIGHT - 2 * MARGIN - GAP) / 2;

  for (let i = 0; i < pages.length; i += 2) {
    const page = output.addPage([LETTER_WIDTH, LETTER_HEIGHT]);

    // Etiqueta superior
    await placeLabel(output, page, source, i, {
      x: MARGIN,
      y: MARGIN + slotHeight + GAP,
      w: slotWidth,
      h: slotHeight,
    });

    // Etiqueta inferior (si existe)
    if (i + 1 < pages.length) {
      await placeLabel(output, page, source, i + 1, {
        x: MARGIN,
        y: MARGIN,
        w: slotWidth,
        h: slotHeight,
      });
    }
  }

  const bytes = await output.save();
  return Buffer.from(bytes);
}

async function placeLabel(
  doc: PDFDocument,
  target: ReturnType<PDFDocument["addPage"]>,
  source: PDFDocument,
  pageIdx: number,
  slot: { x: number; y: number; w: number; h: number }
) {
  const srcPages = source.getPages();
  if (pageIdx >= srcPages.length) return;

  const [embedded] = await doc.embedPages([srcPages[pageIdx]]);

  // Escalar: llenar slot × 1.3 para que la guía sea legible al escanear
  const fitScale = Math.min(slot.w / embedded.width, slot.h / embedded.height);
  const scale = fitScale * 1.17;

  const drawW = embedded.width * scale;
  const drawH = embedded.height * scale;

  // Centrar en el slot con offset vertical para bajar la etiqueta
  const VERTICAL_OFFSET = -100; // pts negativos = bajar en la hoja (~3.5cm)
  const x = slot.x + (slot.w - drawW) / 2;
  const y = slot.y + (slot.h - drawH) / 2 + VERTICAL_OFFSET;

  target.drawPage(embedded, { x, y, width: drawW, height: drawH });
}
