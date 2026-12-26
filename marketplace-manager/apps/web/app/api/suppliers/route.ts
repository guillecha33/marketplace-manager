import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { requireSession } from "@/lib/api-auth";

const supplierSchema = z.object({
  name: z.string().min(1),
  contact: z.string().optional().default(""),
  phone: z.string().optional().default(""),
  email: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const suppliers = await db.supplier.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { purchaseOrders: true } } },
    });
    return NextResponse.json(suppliers);
  } catch (error) {
    console.error("Error fetching suppliers:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener proveedores" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  try {
    const body = await request.json();
    const data = supplierSchema.parse(body);
    const supplier = await db.supplier.create({ data });
    return NextResponse.json(supplier, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 });
    }
    console.error("Error creating supplier:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al crear proveedor" }, { status: 500 });
  }
}
