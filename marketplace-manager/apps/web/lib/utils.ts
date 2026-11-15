import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
  }).format(price);
}

export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat("es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(date));
}

export const PRODUCT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Activo",
  PAUSED: "Pausado",
  SOLD: "Vendido",
  OUT_OF_STOCK: "Sin stock",
};

export const LISTING_STATUS_LABELS: Record<string, string> = {
  PENDING: "Pendiente",
  PUBLISHED: "Publicado",
  PAUSED: "Pausado",
  SOLD: "Vendido",
  NEEDS_UPDATE: "Actualizar",
};

export const PRODUCT_STATUS_COLORS: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-800",
  PAUSED: "bg-yellow-100 text-yellow-800",
  SOLD: "bg-gray-100 text-gray-800",
  OUT_OF_STOCK: "bg-red-100 text-red-800",
};

export const LISTING_STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-800",
  PUBLISHED: "bg-green-100 text-green-800",
  PAUSED: "bg-gray-100 text-gray-800",
  SOLD: "bg-blue-100 text-blue-800",
  NEEDS_UPDATE: "bg-orange-100 text-orange-800",
};
