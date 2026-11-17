import { describe, it, expect } from "vitest";
import { sortImages, getCoverImage, buildReorderMoves } from "../lib/image-order";

const images = [
  { url: "/img/c.png", order: 2, isCover: false },
  { url: "/img/a.png", order: 0, isCover: true },
  { url: "/img/b.png", order: 1, isCover: false },
];

describe("sortImages", () => {
  it("ordena imágenes por order ascendente", () => {
    const sorted = sortImages(images);
    expect(sorted.map((i) => i.order)).toEqual([0, 1, 2]);
  });

  it("no muta el array original", () => {
    const copy = [...images];
    sortImages(copy);
    expect(copy[0].order).toBe(2); // sin cambios
  });

  it("maneja array vacío", () => {
    expect(sortImages([])).toEqual([]);
  });
});

describe("getCoverImage", () => {
  it("retorna la imagen marcada como portada", () => {
    const cover = getCoverImage(images);
    expect(cover?.isCover).toBe(true);
    expect(cover?.url).toBe("/img/a.png");
  });

  it("retorna la primera en orden cuando no hay portada", () => {
    const noCovers = images.map((i) => ({ ...i, isCover: false }));
    const cover = getCoverImage(noCovers);
    expect(cover?.order).toBe(0);
  });

  it("retorna undefined en array vacío", () => {
    expect(getCoverImage([])).toBeUndefined();
  });
});

describe("buildReorderMoves", () => {
  it("genera moves 0-based para los ids dados", () => {
    const moves = buildReorderMoves(["id-a", "id-b", "id-c"]);
    expect(moves).toEqual([
      { imageId: "id-a", order: 0 },
      { imageId: "id-b", order: 1 },
      { imageId: "id-c", order: 2 },
    ]);
  });

  it("respeta startOrder personalizado", () => {
    const moves = buildReorderMoves(["x", "y"], 5);
    expect(moves[0].order).toBe(5);
    expect(moves[1].order).toBe(6);
  });

  it("array vacío → array vacío", () => {
    expect(buildReorderMoves([])).toEqual([]);
  });
});
