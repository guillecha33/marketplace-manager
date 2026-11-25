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

export async function POST(_request: NextRequest) {
  const s = await requireSession();
  if (s instanceof Response) return s;

  const presentation = await getOrCreatePresentation();

  const updated = await db.presentation.update({
    where: { id: presentation.id },
    data: { publishedAt: new Date() },
  });

  return NextResponse.json({ publishedAt: updated.publishedAt });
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
