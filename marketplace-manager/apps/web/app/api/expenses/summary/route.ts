/**
 * GET /api/expenses/summary → resumen del dashboard de gastos
 *
 * Query params:
 *   ?days=30        → últimos N días (default 30)
 *   ?from=ISO&to=ISO → rango personalizado
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  try {
    const { searchParams } = request.nextUrl;
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const days = parseInt(searchParams.get("days") ?? "30", 10);

    const now = new Date();
    const to = toParam ? new Date(toParam) : now;
    const from = fromParam
      ? new Date(fromParam)
      : new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    // Period duration in days
    const periodDays = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)));

    // Previous period for comparison
    const prevFrom = new Date(from.getTime() - periodDays * 24 * 60 * 60 * 1000);
    const prevTo = new Date(from.getTime() - 1);

    // Fetch current and previous period expenses
    const [currentExpenses, prevExpenses] = await Promise.all([
      db.expense.findMany({
        where: { date: { gte: from, lte: to } },
        select: { amount: true, category: true, date: true },
      }),
      db.expense.findMany({
        where: { date: { gte: prevFrom, lte: prevTo } },
        select: { amount: true },
      }),
    ]);

    // Total expenses
    const totalExpenses = currentExpenses.reduce((sum, e) => sum + e.amount, 0);
    const prevTotalExpenses = prevExpenses.reduce((sum, e) => sum + e.amount, 0);

    // Expenses by category
    const expensesByCategory: Record<string, number> = {};
    for (const e of currentExpenses) {
      expensesByCategory[e.category] = (expensesByCategory[e.category] ?? 0) + e.amount;
    }

    // Expenses by month (last 6 months)
    const expensesByMonth: { month: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthLabel = d.toLocaleDateString("es-MX", { month: "short", year: "2-digit" });
      const monthExpenses = currentExpenses
        .filter((e) => {
          const ed = new Date(e.date);
          return ed >= d && ed <= monthEnd;
        })
        .reduce((sum, e) => sum + e.amount, 0);
      expensesByMonth.push({ month: monthLabel, total: monthExpenses });
    }

    // Top 5 categories
    const topCategories = Object.entries(expensesByCategory)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, total]) => ({ category, total }));

    // Average daily expense
    const avgDailyExpense = totalExpenses / periodDays;

    // Comparison with previous period
    const comparisonWithPrevPeriod =
      prevTotalExpenses > 0
        ? ((totalExpenses - prevTotalExpenses) / prevTotalExpenses) * 100
        : totalExpenses > 0
          ? 100
          : 0;

    return NextResponse.json({
      totalExpenses,
      expensesByCategory,
      expensesByMonth,
      topCategories,
      avgDailyExpense,
      comparisonWithPrevPeriod,
    });
  } catch (error) {
    console.error("Error al obtener resumen de gastos:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error al obtener resumen" }, { status: 500 });
  }
}
