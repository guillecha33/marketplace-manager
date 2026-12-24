/**
 * GET  /api/customers  → listar clientes con paginación y búsqueda
 * POST /api/customers  → crear nuevo cliente
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { z } from "zod";

const createCustomerSchema = z.object({
  name: z.string().min(1, "El nombre es obligatorio").max(200),
  phone: z.string().max(50).optional(),
  email: z.string().max(200).optional(),
  notes: z.string().max(1000).optional(),
});

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20", 10)));
    const search = searchParams.get("search") ?? "";

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    const [customers, total] = await Promise.all([
      db.customer.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          orders: {
            select: { total: true, createdAt: true },
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      db.customer.count({ where }),
    ]);

    const items = customers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      notes: c.notes,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      orderCount: c.orders.length,
      totalSpent: c.orders.reduce((sum, o) => sum + o.total, 0),
      lastOrderAt: c.orders[0]?.createdAt ?? null,
    }));

    return NextResponse.json({
      customers: items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Error al listar clientes:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al listar clientes" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const body = await request.json();
    const data = createCustomerSchema.parse(body);

    const customer = await db.customer.create({
      data: {
        name: data.name,
        phone: data.phone ?? "",
        email: data.email ?? "",
        notes: data.notes ?? "",
      },
    });

    return NextResponse.json(customer, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error al crear cliente:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear cliente" }, { status: 500 });
  }
}
