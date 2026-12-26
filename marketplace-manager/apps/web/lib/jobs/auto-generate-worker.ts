/**
 * Worker de generación automática de contenido.
 * Encuentra productos activos sin borradores y genera uno con la IA.
 */
import { db } from "@/lib/db";

interface AutoGenerateResult {
  processed: number;
  generated: number;
  skipped: number;
  errors: string[];
}

export async function processAutoGenerate(limit = 5): Promise<AutoGenerateResult> {
  const result: AutoGenerateResult = { processed: 0, generated: 0, skipped: 0, errors: [] };

  try {
    // Productos activos sin borradores
    const products = await db.product.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        drafts: { none: {} },
      },
      select: {
        id: true,
        title: true,
        category: true,
        condition: true,
        price: true,
        description: true,
        variants: { select: { size: true } },
      },
      take: limit,
      orderBy: { createdAt: "desc" },
    });

    if (products.length === 0) return result;

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      // Usar fallback local
      for (const product of products) {
        result.processed++;
        try {
          const sizes = product.variants.map((v) => v.size).filter(Boolean).join(", ");
          await db.listingDraft.create({
            data: {
              productId: product.id,
              title: `${product.title}${sizes ? ` | Tallas: ${sizes}` : ""} — $${product.price} MXN`.slice(0, 100),
              description: `${product.title}. ${product.description || "Producto disponible."}`.slice(0, 500),
              platform: "facebook",
            },
          });
          result.generated++;
        } catch (err) {
          result.errors.push(`${product.id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return result;
    }

    // Con API key: generar con Claude
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey });

    for (const product of products) {
      result.processed++;
      try {
        const sizes = product.variants.map((v) => v.size).filter(Boolean).join(", ");
        const prompt = `Genera un título (max 100 chars) y descripción corta (130-180 palabras) en español mexicano para vender este producto en Facebook Marketplace:
Producto: ${product.title}
Categoría: ${product.category}
Condición: ${product.condition === "used" ? "Usado" : "Nuevo"}
Precio: $${product.price} MXN
${sizes ? `Tallas: ${sizes}` : ""}
${product.description ? `Info: ${product.description}` : ""}

Responde JSON: {"title":"...","description":"..."}`;

        const msg = await client.messages.create({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 1024,
          messages: [{ role: "user", content: prompt }],
        });

        const text = msg.content[0].type === "text" ? msg.content[0].text : "";
        const parsed = JSON.parse(text);

        await db.listingDraft.create({
          data: {
            productId: product.id,
            title: (parsed.title || product.title).slice(0, 200),
            description: (parsed.description || product.description || "").slice(0, 2000),
            platform: "facebook",
          },
        });
        result.generated++;
      } catch (err) {
        result.errors.push(`${product.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    result.errors.push(`General: ${err instanceof Error ? err.message : String(err)}`);
  }

  return result;
}
