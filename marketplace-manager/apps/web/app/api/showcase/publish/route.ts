/**
 * POST   /api/showcase/publish  → publicar la presentación (activa en TV)
 * DELETE /api/showcase/publish  → despublicar (pasa a borrador)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { getOrCreatePresentation } from "@/lib/showcase-db";

export async function GET(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const presentation = await getOrCreatePresentation();
  return NextResponse.json({ publishedAt: presentation.publishedAt });
}

export async function POST(request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const presentation = await getOrCreatePresentation();

  // Opcionales: campos de programación
  const scheduleData: Record<string, unknown> = {};
  try {
    const body = await request.json().catch(() => null);
    if (body) {
      if (body.season !== undefined) scheduleData.season = body.season || null;
      if (body.startTime !== undefined) scheduleData.startTime = body.startTime || null;
      if (body.endTime !== undefined) scheduleData.endTime = body.endTime || null;
      if (body.activeDays !== undefined) scheduleData.activeDays = body.activeDays || null;
      if (body.priority !== undefined) scheduleData.priority = Number(body.priority) || 0;
    }
  } catch { /* ignore parse errors — publish without schedule */ }

  const updated = await db.presentation.update({
    where: { id: presentation.id },
    data: { publishedAt: new Date(), ...scheduleData },
  });

  return NextResponse.json({
    publishedAt: updated.publishedAt,
    season: updated.season,
    startTime: updated.startTime,
    endTime: updated.endTime,
    activeDays: updated.activeDays,
    priority: updated.priority,
  });
}

export async function DELETE(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const presentation = await getOrCreatePresentation();

  const updated = await db.presentation.update({
    where: { id: presentation.id },
    data: { publishedAt: null },
  });

  return NextResponse.json({ publishedAt: updated.publishedAt });
}
