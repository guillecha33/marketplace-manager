import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";

export async function GET() {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const user = s.user as { id?: string; name?: string | null; email?: string | null; role?: string };
  return NextResponse.json({
    id: user.id ?? null,
    name: user.name ?? null,
    email: user.email ?? null,
    role: user.role ?? null,
  });
}
