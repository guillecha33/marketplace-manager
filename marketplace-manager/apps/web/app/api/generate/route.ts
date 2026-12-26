import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const generateSchema = z.object({
  productId: z.string(),
  title: z.string(),
  category: z.string(),
  condition: z.enum(["new", "used"]).optional().default("new"),
  price: z.number(),
  description: z.string().optional().default(""),
  sizes: z.string().optional().default(""),
  templateId: z.string().optional().nullable(),
  platform: z.enum(["facebook", "mercadolibre", "web", "general"]).optional().default("facebook"),
});

// ── Variación de enfoque — garantiza redacciones diferentes en cada regeneración

const VARIATION_STYLES = [
  "Abre con una pregunta o situación cotidiana que conecte emocionalmente con el comprador.",
  "Comienza enfatizando la ocasión o evento perfecto para el que está pensado este producto.",
  "Inicia describiendo la experiencia y la transformación que vivirá quien lo use.",
  "Empieza resaltando el impacto visual y la reacción positiva que provocará en los demás.",
  "Arranca con el beneficio más atractivo del producto para el comprador objetivo.",
];

function pickVariationStyle(): string {
  return VARIATION_STYLES[Math.floor(Math.random() * VARIATION_STYLES.length)];
}

// ── Fallback cuando no hay API key ─────────────────────────────────────────────

function generateFallback(data: {
  title: string;
  category: string;
  condition: "new" | "used";
  price: number;
  description: string;
  sizes: string;
}) {
  const { title, price, sizes, category, condition, description } = data;
  const sizesLine = sizes ? `Disponible en tallas: ${sizes}. ` : "";
  const categoryNote =
    category && category !== "General" ? `, dentro de la categoría ${category},` : "";
  const extraInfo = description ? ` ${description}` : "";
  const conditionLine = condition === "used" ? "Condición: Usado. " : "";

  const mainDesc =
    `¿Buscas el disfraz perfecto para tu próxima celebración? ${title}${categoryNote} ` +
    `es la opción ideal para quienes desean lucir un look llamativo, divertido y memorable ` +
    `en cualquier evento especial.${extraInfo}\n\n` +
    `Con un diseño atractivo y versátil, es perfecto para Halloween, fiestas de disfraces, ` +
    `eventos escolares y celebraciones temáticas de todo tipo. Una excelente propuesta para ` +
    `niños y adultos que quieren ser el centro de atención de la fiesta.\n\n` +
    `${sizesLine}${conditionLine}` +
    `Pensado para quienes buscan originalidad y un estilo inconfundible a un precio accesible.\n\n` +
    `Precio: $${price} MXN. ¿Te interesa? ¡Escríbenos para más información!`;

  return {
    title: `${title}${sizes ? ` | Tallas: ${sizes}` : ""} — $${price} MXN`.slice(0, 100),
    description: mainDesc,
    variation1: {
      title: `${title} | $${price} MXN${sizes ? ` — Tallas: ${sizes}` : ""}`.slice(0, 100),
      description:
        `¡${title} al mejor precio! ${conditionLine}Perfecto para toda ocasión especial.${extraInfo} ` +
        `${sizesLine}Precio: $${price} MXN. ¡Contáctanos para disponibilidad!`,
    },
    variation2: {
      title: `${title} — Disfraces Originales | $${price} MXN`.slice(0, 100),
      description:
        `${title}${extraInfo} ${conditionLine}Ideal para Halloween y fiestas de disfraces. ` +
        `${sizesLine}Precio: $${price} MXN. ¡Pregunta por disponibilidad!`,
    },
  };
}

// ── Route handler ──────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const body = await request.json();
    const data = generateSchema.parse(body);

    // Cargar plantilla si se proporcionó templateId
    let templateGuide = "";
    if (data.templateId) {
      try {
        const tpl = await db.template.findUnique({ where: { id: data.templateId } });
        if (tpl) {
          templateGuide = `\nEstilo de referencia — sigue este formato para el título y descripción:\nTítulo de ejemplo: "${tpl.titleTpl}"\nDescripción de ejemplo: "${tpl.descTpl}"\nAdapta el contenido al producto actual manteniendo el estilo y estructura de los ejemplos.`;
        }
      } catch {
        // Ignorar si falla — continuar sin plantilla
      }
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      const result = generateFallback(data);
      return NextResponse.json(result);
    }

    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey });

    const sizesSection = data.sizes ? `Tallas disponibles: ${data.sizes}` : "";
    const conditionSection = data.condition === "used" ? "Condición del producto: USADO. Indícala con claridad y no lo describas como nuevo." : "Condición del producto: NUEVO.";
    const descSection = data.description ? `Información adicional: ${data.description}` : "";
    const variationHint = pickVariationStyle();

    const platformInstructions: Record<string, string> = {
      facebook: `Genera una descripción de producto en español mexicano para Facebook Marketplace.
- Extensión: entre 130 y 180 palabras.
- Tono: comercial, persuasivo, cálido y profesional.
- Estructura: introducción atractiva → beneficios → características → cierre con invitación a preguntar.
- Título: máximo 100 caracteres, optimizado para búsquedas en Facebook.`,
      mercadolibre: `Genera una descripción de producto en español mexicano para MercadoLibre.
- Extensión: entre 150 y 250 palabras.
- Tono: profesional, detallado y orientado a conversión.
- Estructura: título descriptivo con keywords → descripción detallada → especificaciones → condiciones de venta.
- Título: máximo 60 caracteres, incluye palabras clave de búsqueda.
- Incluye sección de "Características" con viñetas si hay datos suficientes.
- NO incluir precio en el título (MercadoLibre lo muestra aparte).`,
      web: `Genera una descripción de producto en español mexicano para tienda web (disfracesmary.com).
- Extensión: entre 100 y 150 palabras.
- Tono: amigable, informativo y orientado al SEO.
- Estructura: descripción atractiva → ocasiones de uso → características.
- Título: máximo 80 caracteres, descriptivo y con keywords naturales.`,
      general: `Genera una descripción de producto en español mexicano adaptable a cualquier plataforma.
- Extensión: entre 130 y 180 palabras.
- Tono: comercial, persuasivo, cálido y profesional.
- Estructura: introducción atractiva → beneficios → características → cierre.
- Título: máximo 100 caracteres.`,
    };

    const platformGuide = platformInstructions[data.platform] || platformInstructions.general;

    const prompt = `Eres un experto en copywriting comercial para venta de disfraces y accesorios en México.

Producto: ${data.title}
Categoría: ${data.category}
${conditionSection}
Precio: $${data.price} MXN
${sizesSection}
${descSection}
${templateGuide}

${platformGuide}

Instrucciones adicionales:
- Enfoque para esta generación: ${variationHint}
- Emojis: 0 a 2 como máximo, solo si aportan valor visual. Pueden ser ninguno.
- PROHIBIDO: urgencias falsas ("últimas piezas"), superlativos no comprobados ("la mejor calidad"), afirmaciones sobre envíos o garantías no indicados explícitamente.
- PROHIBIDO inventar: materiales, tallas, colores, accesorios, marca ni ningún dato no incluido arriba. Si un dato no está disponible, omítelo.

Genera también dos variaciones adicionales con diferente enfoque, cada una entre 80 y 150 palabras.

Responde ÚNICAMENTE con un objeto JSON válido (sin markdown, sin texto extra):
{
  "title": "...",
  "description": "...",
  "variation1": { "title": "...", "description": "..." },
  "variation2": { "title": "...", "description": "..." }
}`;

    const message = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 2048,
      messages: [{ role: "user", content: prompt }],
    });

    const content = message.content[0];
    if (content.type !== "text") {
      throw new Error("Unexpected response type from Claude");
    }

    try {
      const result = JSON.parse(content.text);
      return NextResponse.json(result);
    } catch {
      const result = generateFallback(data);
      return NextResponse.json(result);
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error generating text:", error instanceof Error ? error.message : String(error));
    try {
      const body = await request.json().catch(() => ({}));
      const result = generateFallback({
        title: body.title || "Producto",
        category: body.category || "",
        condition: body.condition === "used" ? "used" : "new",
        price: body.price || 0,
        description: body.description || "",
        sizes: body.sizes || "",
      });
      return NextResponse.json(result);
    } catch {
      return NextResponse.json({ error: "Error al generar texto" }, { status: 500 });
    }
  }
}
