import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const createSchema = z.object({
  orderId: z.string().optional().nullable(),
  productId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  type: z.enum(["refund", "exchange", "credit", "rejected"]).optional().default("refund"),
  reason: z.enum(["defective", "wrong_size", "not_as_described", "changed_mind", "damaged", "other"]).optional().default("other"),
  description: z.string().optional().default(""),
  amount: z.number().min(0).optional().default(0),
  notes: z.string().optional().default(""),
});

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const status = new URL(request.url).searchParams.get("status") || "";
    const where = status ? { status } : {};

    const returns = await db.return.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        order: { select: { orderNumber: true } },
        createdBy: { select: { name: true } },
      },
    });

    return NextResponse.json(returns);
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id ?? null;

  try {
    const body = await request.json();
    const data = createSchema.parse(body);

    const returnItem = await db.return.create({
      data: {
        ...data,
        createdById: userId,
      },
      include: {
        order: { select: { orderNumber: true } },
      },
    });

    return NextResponse.json(returnItem, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.errors }, { status: 400 });
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
