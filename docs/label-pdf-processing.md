# Procesamiento PDF de etiquetas

## Objetivo

Tomar etiquetas PDF descargadas de Mercado Libre y preparar documentos optimizados para impresión en Brother DCP-T730DW: 2 etiquetas por hoja, escala 130%, papel carta vertical.

## Pipeline de procesamiento

```
PDF original de ML (1 etiqueta por página)
  → Validar: magic bytes %PDF, parseable con pdf-lib
  → Medir: obtener dimensiones de cada página
  → Transformar: layout 2-up + escala configurable
  → Generar: nuevo PDF con layout de impresión
  → Guardar: separado del original (nunca sobrescribir)
```

## Configuración de impresión (perfil por defecto)

| Parámetro | Valor default | Configurable |
|-----------|---------------|-------------|
| Papel | Carta (8.5" × 11" = 612 × 792 pt) | Sí |
| Orientación | Vertical (portrait) | Sí |
| Escala | 130% | Sí (50-200%) |
| Etiquetas por hoja | 2 (vertical stack) | Sí (1-4) |
| Separación vertical | 10pt | Sí |
| Márgenes | 20pt todos | Sí |
| Rotación | 0° | Sí (0/90/180/270) |

## Layout 2-up vertical (default)

```
┌─────────────────────────┐
│       Margen top         │
│  ┌───────────────────┐  │
│  │                   │  │
│  │   Etiqueta 1      │  │
│  │   (escalada 130%) │  │
│  │                   │  │
│  └───────────────────┘  │
│       Separación         │
│  ┌───────────────────┐  │
│  │                   │  │
│  │   Etiqueta 2      │  │
│  │   (escalada 130%) │  │
│  │                   │  │
│  └───────────────────┘  │
│       Margen bottom      │
└─────────────────────────┘
     Papel carta vertical
```

## Cálculo de distribución

```typescript
const pageWidth = 612;   // carta en points
const pageHeight = 792;

const usableWidth = pageWidth - margin.left - margin.right;
const usableHeight = pageHeight - margin.top - margin.bottom;

// Área disponible por etiqueta (2-up vertical)
const slotHeight = (usableHeight - separation * (labelsPerSheet - 1)) / labelsPerSheet;
const slotWidth = usableWidth;

// Escala final = min(fitScale, userScale)
const fitScaleX = slotWidth / labelOriginalWidth;
const fitScaleY = slotHeight / labelOriginalHeight;
const fitScale = Math.min(fitScaleX, fitScaleY);
const finalScale = Math.min(fitScale, userScale);

// Centrar en slot
const scaledWidth = labelOriginalWidth * finalScale;
const scaledHeight = labelOriginalHeight * finalScale;
const offsetX = margin.left + (slotWidth - scaledWidth) / 2;
const offsetY = margin.bottom + slotIndex * (slotHeight + separation) + (slotHeight - scaledHeight) / 2;
```

## Validaciones

| Validación | Qué verifica | Acción si falla |
|-----------|-------------|----------------|
| Magic bytes | Primeros 5 bytes = `%PDF-` | Marcar como corrupto, no procesar |
| Parseable | pdf-lib puede abrir | Marcar como corrupto, guardar original |
| Dimensiones | Página > 0pt en ambos ejes | Alertar, usar defaults |
| Escala | La etiqueta escalada cabe en el slot | Reducir escala automáticamente |
| Recorte | La etiqueta no excede márgenes imprimibles | Ajustar escala o alertar |

## Tecnología

- **pdf-lib** (npm): Puro JavaScript, sin dependencias nativas. Funciona en Node.js y browser.
- Se usa tanto en el server (para preparar vista previa) como en el agente local (para generar el PDF de impresión).

## Perfiles de impresión

Almacenados en BD (`PrinterConfiguration`). Permiten distintos perfiles para diferentes tipos de etiquetas:

```json
{
  "name": "Brother DCP-T730DW — 2-up",
  "paperSize": "letter",
  "orientation": "portrait",
  "scale": 1.3,
  "labelsPerSheet": 2,
  "separation": 10,
  "margins": { "top": 20, "right": 20, "bottom": 20, "left": 20 },
  "rotation": 0
}
```

## Archivos generados

| Archivo | Propósito | Se modifica |
|---------|-----------|-------------|
| `original_{shipmentId}.pdf` | PDF tal como lo entregó ML | Nunca |
| `print_{shipmentId}_{profile}.pdf` | PDF preparado para impresión | Regenerable |
| `preview_{shipmentId}.png` | Vista previa para UI | Regenerable |

## Limitaciones

1. La escala 130% puede no ser compatible con todas las etiquetas. Si la etiqueta escalada no cabe, se reduce automáticamente.
2. ML puede cambiar el formato de sus etiquetas sin aviso. El procesador debe ser tolerante a cambios de dimensiones.
3. Las etiquetas ZPL (impresoras térmicas) no se procesan — solo PDF.
