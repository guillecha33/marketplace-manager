/**
 * GET  /api/notifications — listar notificaciones del usuario
 * POST /api/notifications/mark-read — marcar como leídas
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id;
  if (!userId) return NextResponse.json({ error: "No user" }, { status: 401 });

  try {
    const unreadOnly = new URL(request.url).searchParams.get("unread") === "true";

    const [notifications, unreadCount] = await Promise.all([
      db.notification.findMany({
        where: {
          OR: [{ userId }, { userId: null }], // null = broadcast
          ...(unreadOnly ? { read: false } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      db.notification.count({
        where: {
          OR: [{ userId }, { userId: null }],
          read: false,
        },
      }),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;
  const userId = (s.user as { id?: string }).id;
  if (!userId) return NextResponse.json({ error: "No user" }, { status: 401 });

  try {
    const body = await request.json();
    const ids = body.ids as string[] | undefined;

    if (ids && Array.isArray(ids)) {
      await db.notification.updateMany({
        where: { id: { in: ids } },
        data: { read: true },
      });
    } else {
      // Mark all as read
      await db.notification.updateMany({
        where: {
          OR: [{ userId }, { userId: null }],
          read: false,
        },
        data: { read: true },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
