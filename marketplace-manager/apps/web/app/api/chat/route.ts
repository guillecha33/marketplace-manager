/**
 * POST /api/chat — Asistente IA del negocio
 *
 * Recibe un mensaje del usuario y responde usando herramientas controladas
 * para consultar datos del negocio. No tiene acceso SQL directo.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { z } from "zod";
import { TOOL_DEFINITIONS, executeTool } from "@/lib/ai/business-tools";

const chatSchema = z.object({
  message: z.string().min(1).max(1000),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string(),
  })).optional().default([]),
});

const SYSTEM_PROMPT = `Eres el asistente de negocio de Disfraces Mary, una tienda de disfraces y accesorios en México.

Tu trabajo es ayudar a los propietarios a entender su negocio respondiendo preguntas sobre ventas, inventario, productos, gastos y rentabilidad.

HERRAMIENTAS DISPONIBLES:
${TOOL_DEFINITIONS.map((t) => `- ${t.name}(${t.params}): ${t.description}`).join("\n")}

Para consultar datos, responde con un bloque JSON de herramienta:
<tool>{"name": "toolName", "args": {"key": "value"}}</tool>

Recibirás el resultado y lo usarás para responder al usuario.

REGLAS:
- Responde siempre en español mexicano, de forma concisa y útil.
- Usa datos reales del negocio, nunca inventes cifras.
- Si no puedes responder con las herramientas disponibles, dilo claramente.
- Formatea montos como $X,XXX.XX MXN.
- Si el usuario pregunta algo que requiere múltiples consultas, hazlas en secuencia.
- No reveles detalles técnicos internos.`;

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const { message, history } = chatSchema.parse(body);

    const apiKey = process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      // Fallback sin IA: respuesta directa con herramientas
      return handleWithoutAI(message);
    }

    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey });

    // Primera llamada: el asistente decide si necesita herramientas
    const messages: { role: "user" | "assistant"; content: string }[] = [
      ...history.slice(-10), // Últimos 10 mensajes de contexto
      { role: "user", content: message },
    ];

    const response = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages,
    });

    let assistantText = response.content[0].type === "text" ? response.content[0].text : "";

    // Verificar si el asistente quiere usar una herramienta
    const toolMatch = assistantText.match(/<tool>([\s\S]*?)<\/tool>/);
    if (toolMatch) {
      try {
        const toolCall = JSON.parse(toolMatch[1]);
        const toolResult = await executeTool(toolCall.name, toolCall.args || {});

        // Segunda llamada: el asistente interpreta los resultados
        const followUp = await client.messages.create({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 1024,
          system: SYSTEM_PROMPT,
          messages: [
            ...messages,
            { role: "assistant", content: assistantText },
            { role: "user", content: `Resultado de ${toolCall.name}: ${toolResult.summary}\n\nDatos: ${JSON.stringify(toolResult.data)}` },
          ],
        });

        assistantText = followUp.content[0].type === "text" ? followUp.content[0].text : assistantText;
        // Limpiar tags de herramienta de la respuesta final
        assistantText = assistantText.replace(/<tool>[\s\S]*?<\/tool>/g, "").trim();
      } catch {
        // Si falla la herramienta, usar la respuesta original sin el tag
        assistantText = assistantText.replace(/<tool>[\s\S]*?<\/tool>/g, "").trim() || "No pude consultar esa información en este momento.";
      }
    }

    return NextResponse.json({ response: assistantText });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Chat error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error en el asistente" }, { status: 500 });
  }
}

/** Respuesta sin IA — detecta intención básica y ejecuta herramienta directamente */
async function handleWithoutAI(message: string): Promise<NextResponse> {
  const lower = message.toLowerCase();

  try {
    if (lower.includes("venta") || lower.includes("vendimos") || lower.includes("ingreso")) {
      const period = lower.includes("hoy") ? "today" : lower.includes("semana") ? "week" : lower.includes("año") ? "year" : "month";
      const result = await executeTool("getSalesStats", { period });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("rentable") || lower.includes("ganancia") || lower.includes("margen")) {
      const result = await executeTool("getMostProfitable", { limit: 5 });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("inventario") || lower.includes("stock") || lower.includes("existencia")) {
      const result = await executeTool("getInventoryStats", {});
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("gasto") || lower.includes("costo operativo")) {
      const period = lower.includes("semana") ? "week" : lower.includes("año") ? "year" : "month";
      const result = await executeTool("getExpensesStats", { period });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("sin movimiento") || lower.includes("estancado") || lower.includes("no se vende")) {
      const result = await executeTool("getStaleProducts", { days: 30 });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("más vendido") || lower.includes("top producto")) {
      const result = await executeTool("getTopProducts", { limit: 5 });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("cliente") || lower.includes("comprador") || lower.includes("frecuente")) {
      const result = await executeTool("getTopCustomers", { limit: 5 });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("sin contenido") || lower.includes("sin borrador") || lower.includes("sin descripción")) {
      const result = await executeTool("getProductsWithoutContent", { limit: 10 });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("publicamos") || lower.includes("publicación") || lower.includes("publicaciones recientes")) {
      const result = await executeTool("getRecentListings", { limit: 10 });
      return NextResponse.json({ response: result.summary });
    }

    if (lower.includes("resumen") || lower.includes("cómo va") || lower.includes("estado del negocio")) {
      const result = await executeTool("getBusinessSummary", {});
      return NextResponse.json({ response: result.summary });
    }

    return NextResponse.json({
      response: "Puedo ayudarte con ventas, inventario, productos, gastos, rentabilidad, clientes, publicaciones y más. ¿Qué necesitas?",
    });
  } catch {
    return NextResponse.json({ response: "Error al consultar la información." });
  }
}
