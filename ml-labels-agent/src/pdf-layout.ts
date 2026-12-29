/**
 * Preprocesa un PDF de etiqueta ML para impresión optimizada.
 *
 * Configuración de impresión objetivo:
 * - Tamaño de papel: Carta (612 x 792 pts)
 * - Páginas por hoja: 2 (una arriba, otra abajo)
 * - Escala: 130%
 * - Orientación: Vertical (Portrait)
 * - Color: Blanco y negro (configurado en la impresora, no en el PDF)
 *
 * El PDF original de ML tiene ~1 página por etiqueta.
 * Este módulo toma N páginas y las distribuye 2-por-hoja en páginas Carta.
 */
import { PDFDocument } from "pdf-lib";

const LETTER_WIDTH = 612;   // 8.5 in × 72 pts
const LETTER_HEIGHT = 792;  // 11 in × 72 pts
const SCALE = 1.3;          // 130%
const MARGIN_X = 10;        // Margen horizontal en pts
const MARGIN_TOP = 10;      // Margen superior en pts
const GAP = 5;              // Espacio entre las dos etiquetas en pts

/**
 * Toma un PDF de etiqueta(s) y produce un PDF con 2 etiquetas por página Carta a 130%.
 */
export async function layoutForPrint(pdfBytes: Buffer): Promise<Buffer> {
  const source = await PDFDocument.load(pdfBytes);
  const sourcePages = source.getPageIndices();

  if (sourcePages.length === 0) {
    return pdfBytes; // Nada que procesar
  }

  const output = await PDFDocument.create();

  // Espacio disponible para cada etiqueta (mitad de la hoja menos márgenes)
  const slotWidth = LETTER_WIDTH - 2 * MARGIN_X;
  const slotHeight = (LETTER_HEIGHT - 2 * MARGIN_TOP - GAP) / 2;

  // Procesar páginas de a pares
  for (let i = 0; i < sourcePages.length; i += 2) {
    const page = output.addPage([LETTER_WIDTH, LETTER_HEIGHT]);

    // Etiqueta superior (slot 0)
    await embedPage(output, page, source, sourcePages[i], {
      x: MARGIN_X,
      y: MARGIN_TOP + slotHeight + GAP, // Desde la mitad hacia arriba
      width: slotWidth,
      height: slotHeight,
    });

    // Etiqueta inferior (slot 1) — si existe
    if (i + 1 < sourcePages.length) {
      await embedPage(output, page, source, sourcePages[i + 1], {
        x: MARGIN_X,
        y: MARGIN_TOP,
        width: slotWidth,
        height: slotHeight,
      });
    }
  }

  const resultBytes = await output.save();
  return Buffer.from(resultBytes);
}

async function embedPage(
  doc: PDFDocument,
  targetPage: ReturnType<typeof doc.addPage>,
  source: PDFDocument,
  pageIndex: number,
  slot: { x: number; y: number; width: number; height: number }
) {
  const [embedded] = await doc.embedPages(source, [pageIndex]);
  const srcWidth = embedded.width;
  const srcHeight = embedded.height;

  // Calcular escala para que la etiqueta quepa en el slot con factor 130%
  const fitScaleX = slot.width / srcWidth;
  const fitScaleY = slot.height / srcHeight;
  const fitScale = Math.min(fitScaleX, fitScaleY);
  const finalScale = fitScale * SCALE;

  // Dimensiones finales de la etiqueta escalada
  const drawWidth = srcWidth * finalScale;
  const drawHeight = srcHeight * finalScale;

  // Centrar en el slot
  const offsetX = slot.x + (slot.width - drawWidth) / 2;
  const offsetY = slot.y + (slot.height - drawHeight) / 2;

  targetPage.drawPage(embedded, {
    x: offsetX,
    y: offsetY,
    width: drawWidth,
    height: drawHeight,
  });
}
