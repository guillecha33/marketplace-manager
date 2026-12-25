/**
 * GET  /api/expenses  → listar gastos con paginación, filtros y resumen
 * POST /api/expenses  → crear nuevo gasto
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const CATEGORIES = ["inventario", "envio", "publicidad", "renta", "servicios", "materiales", "otro"] as const;
const PAYMENT_METHODS = ["efectivo", "transferencia", "tarjeta", "otro"] as const;

const createExpenseSchema = z.object({
  description: z.string().min(1, "La descripción es obligatoria"),
  amount: z.number().positive("El monto debe ser mayor a 0"),
  category: z.enum(CATEGORIES).default("otro"),
  productId: z.string().optional(),
  campaignId: z.string().optional(),
  reference: z.string().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).default("efectivo"),
  date: z.string().datetime().optional(),
  notes: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10)));
    const search = searchParams.get("search") ?? "";
    const category = searchParams.get("category") ?? "";
    const from = searchParams.get("from") ?? "";
    const to = searchParams.get("to") ?? "";

    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { description: { contains: search, mode: "insensitive" } },
        { reference: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ];
    }
    if (category) where.category = category;
    if (from || to) {
      const dateFilter: Record<string, Date> = {};
      if (from) dateFilter.gte = new Date(from);
      if (to) dateFilter.lte = new Date(to);
      where.date = dateFilter;
    }

    const [expenses, total] = await Promise.all([
      db.expense.findMany({
        where,
        orderBy: { date: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.expense.count({ where }),
    ]);

    // Calculate summary for the filtered set (without pagination)
    const allFiltered = await db.expense.findMany({
      where,
      select: { amount: true, category: true, paymentMethod: true },
    });

    let totalAmount = 0;
    const byCategory: Record<string, number> = {};
    const byPaymentMethod: Record<string, number> = {};

    for (const e of allFiltered) {
      totalAmount += e.amount;
      byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
      byPaymentMethod[e.paymentMethod] = (byPaymentMethod[e.paymentMethod] ?? 0) + e.amount;
    }

    return NextResponse.json({
      expenses,
      total,
      page,
      pages: Math.ceil(total / limit),
      summary: {
        totalAmount,
        byCategory,
        byPaymentMethod,
      },
    });
  } catch (error) {
    console.error("Error al listar gastos:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al listar gastos" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createExpenseSchema.parse(body);

    const userId = (s as { user: { id?: string } }).user.id ?? null;

    const expense = await db.expense.create({
      data: {
        description: data.description,
        amount: data.amount,
        category: data.category,
        productId: data.productId ?? null,
        campaignId: data.campaignId ?? null,
        reference: data.reference ?? "",
        paymentMethod: data.paymentMethod,
        date: data.date ? new Date(data.date) : new Date(),
        notes: data.notes ?? "",
        createdById: userId,
      },
    });

    return NextResponse.json(expense, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear gasto:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear gasto" }, { status: 500 });
  }
}
