export interface ImageLike {
  url: string;
  order: number;
  isCover: boolean;
}

/** Ordena imágenes por el campo `order` ascendente. */
export function sortImages<T extends ImageLike>(images: T[]): T[] {
  return [...images].sort((a, b) => a.order - b.order);
}

/** Devuelve la imagen de portada o la primera en orden. */
export function getCoverImage<T extends ImageLike>(images: T[]): T | undefined {
  return images.find((i) => i.isCover) ?? sortImages(images)[0];
}

/** Genera los valores de orden para un reorder (0-based, sin huecos). */
export function buildReorderMoves(
  imageIds: string[],
  startOrder = 0
): { imageId: string; order: number }[] {
  return imageIds.map((imageId, idx) => ({ imageId, order: startOrder + idx }));
}
