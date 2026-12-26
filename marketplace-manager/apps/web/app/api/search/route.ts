/**
 * GET /api/search?q=término — búsqueda global en productos, clientes y pedidos
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const q = new URL(request.url).searchParams.get("q")?.trim() || "";
    if (q.length < 2) {
      return NextResponse.json({ products: [], customers: [], orders: [] });
    }

    const [products, customers, orders] = await Promise.all([
      db.product.findMany({
        where: {
          deletedAt: null,
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { sku: { contains: q, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          title: true,
          sku: true,
          price: true,
          stock: true,
          status: true,
          images: { where: { isCover: true }, take: 1, select: { url: true } },
        },
        take: 5,
        orderBy: { createdAt: "desc" },
      }),
      db.customer.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true, phone: true, email: true },
        take: 5,
      }),
      db.order.findMany({
        where: {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          orderNumber: true,
          total: true,
          status: true,
          customer: { select: { name: true } },
        },
        take: 5,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json({ products, customers, orders });
  } catch (error) {
    console.error("Search error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
