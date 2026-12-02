/**
 * Fuente de verdad de los estados válidos de productos visibles en la API móvil.
 *
 * DRAFT se excluye intencionalmente — los borradores no son visibles para móvil.
 *
 * LIMITACIÓN (documentada): estos estados se mantienen como constante en el backend.
 * Agregar o eliminar un estado requiere un cambio en este archivo y redespliegue.
 * Si en el futuro se necesita administrarlos dinámicamente desde el Manager sin
 * desplegar, habrá que convertirlos en registros configurables en la base de datos.
 */
export const MOBILE_PRODUCT_STATUSES = [
  "ACTIVE",
  "OUT_OF_STOCK",
  "PAUSED",
  "SOLD",
] as const;

export type MobileProductStatus = (typeof MOBILE_PRODUCT_STATUSES)[number];

export function isValidMobileStatus(value: string): value is MobileProductStatus {
  return (MOBILE_PRODUCT_STATUSES as readonly string[]).includes(value);
}
