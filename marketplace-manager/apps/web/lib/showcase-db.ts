/**
 * Helpers de base de datos para el módulo showcase/TV.
 *
 * Presentación global: por ahora el sistema gestiona una única presentación.
 * getOrCreatePresentation() devuelve siempre la misma o la crea si no existe.
 * Cuando se requiera multi-pantalla, se agrega un parámetro de ID aquí.
 */

import { db } from "@/lib/db";
import type { Presentation, Slide } from "@prisma/client";

export type SlideWithProduct = Slide & {
  product: {
    id: string;
    title: string;
    price: number;
    salePrice: number | null;
    images: { url: string; isCover: boolean }[];
  } | null;
};

export type PresentationWithSlides = Presentation & {
  slides: SlideWithProduct[];
};

/** Devuelve la presentación global (crea una si no existe). */
export async function getOrCreatePresentation(): Promise<Presentation> {
  const existing = await db.presentation.findFirst({
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;

  return db.presentation.create({
    data: { name: "Mi televisión" },
  });
}

/** Devuelve la presentación con sus slides ordenados, incluyendo datos de producto. */
export async function getPresentationWithSlides(
  presentationId: string
): Promise<PresentationWithSlides | null> {
  return db.presentation.findUnique({
    where: { id: presentationId },
    include: {
      slides: {
        orderBy: { order: "asc" },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              price: true,
              salePrice: true,
              images: {
                select: { url: true, isCover: true },
                orderBy: { order: "asc" },
                take: 1,
              },
            },
          },
        },
      },
    },
  }) as Promise<PresentationWithSlides | null>;
}

/** Devuelve la presentación publicada más reciente con todos sus slides activos. */
export async function getPublishedPresentation(): Promise<PresentationWithSlides | null> {
  const presentation = await db.presentation.findFirst({
    where: { publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
    include: {
      slides: {
        where: { active: true },
        orderBy: { order: "asc" },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              price: true,
              salePrice: true,
              images: {
                select: { url: true, isCover: true },
                orderBy: { order: "asc" },
                take: 1,
              },
            },
          },
        },
      },
    },
  });
  return presentation as PresentationWithSlides | null;
}
