import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { z } from "zod";

const generateSchema = z.object({
  productId: z.string(),
  title: z.string(),
  category: z.string(),
  price: z.number(),
  description: z.string().optional().default(""),
  sizes: z.string().optional().default(""),
  templateId: z.string().optional().nullable(),
});

function generateFallback(data: {
  title: string;
  category: string;
  price: number;
  description: string;
  sizes: string;
}) {
  const { title, price, sizes } = data;
  const sizesText = sizes ? `Tallas: ${sizes}` : "";

  return {
    title: `🎭 ${title} - ${sizesText} | Envío disponible`.slice(0, 100),
    description: `✨ ${title} de excelente calidad!\n\n📏 ${sizesText}\n💰 Precio: $${price} MXN\n\n${data.description}\n\n📦 Envío a todo México\n📲 ¡Escríbeme para más información!`.slice(0, 400),
    variation1: {
      title: `🌟 ${title} Disponible - $${price} MXN ${sizesText}`.slice(0, 100),
      description: `🎉 ¡${title} a un precio increíble!\n\n💰 Solo $${price} MXN\n📏 ${sizesText}\n\n${data.description}\n\n🚀 Envío rápido a todo México!`.slice(0, 400),
    },
    variation2: {
      title: `${title} | Precio: $${price} MXN | ${sizesText}`.slice(0, 100),
      description: `${title}\n\n${data.description}\n\n✅ ${sizesText}\n✅ Precio: $${price} MXN\n✅ Envío disponible\n\n📲 Contáctame!`.slice(0, 400),
    },
  };
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const body = await request.json();
    const data = generateSchema.parse(body);

    const apiKey = process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      // Fallback without API key
      const result = generateFallback(data);
      return NextResponse.json(result);
    }

    // Use Anthropic Claude API
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey });

    const prompt = `You are a sales copywriter expert for Facebook Marketplace Mexico.
Generate an optimized listing for the following product.

Product: ${data.title}
Category: ${data.category}
Price: $${data.price} MXN
Description: ${data.description}
Sizes available: ${data.sizes}

Requirements:
- Title: max 100 characters, include key search terms
- Description: 200-400 characters, friendly Mexican Spanish, include sizes/colors if applicable
- Include relevant emojis
- Mention the price clearly
- Add a call to action

Return ONLY a valid JSON object (no markdown, no extra text) with:
{
  "title": "...",
  "description": "...",
  "variation1": { "title": "...", "description": "..." },
  "variation2": { "title": "...", "description": "..." }
}`;

    const message = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1024,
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
      // If JSON parsing fails, use fallback
      const result = generateFallback(data);
      return NextResponse.json(result);
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error generating text:", error instanceof Error ? error.message : String(error));
    // Return fallback on any error
    try {
      const body = await request.json().catch(() => ({}));
      const result = generateFallback({
        title: body.title || "Producto",
        category: body.category || "",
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
