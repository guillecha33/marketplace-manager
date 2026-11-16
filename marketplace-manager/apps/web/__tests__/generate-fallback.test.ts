import { describe, it, expect } from "vitest";
import { generateFallback } from "../lib/generate-fallback";

const BASE = {
  title: "Disfraz de Catrina",
  category: "Disfraces",
  price: 380,
  description: "Vestido negro con flores",
  sizes: "S, M, L",
};

describe("generateFallback", () => {
  it("retorna título, description, variation1 y variation2", () => {
    const result = generateFallback(BASE);
    expect(result).toHaveProperty("title");
    expect(result).toHaveProperty("description");
    expect(result).toHaveProperty("variation1");
    expect(result).toHaveProperty("variation2");
  });

  it("título incluye el nombre del producto", () => {
    const result = generateFallback(BASE);
    expect(result.title).toContain("Disfraz de Catrina");
  });

  it("descripción incluye el precio", () => {
    const result = generateFallback(BASE);
    expect(result.description).toContain("380");
  });

  it("descripción incluye las tallas", () => {
    const result = generateFallback(BASE);
    expect(result.description).toContain("S, M, L");
  });

  it("título no excede 100 caracteres", () => {
    const result = generateFallback({ ...BASE, title: "A".repeat(200) });
    expect(result.title.length).toBeLessThanOrEqual(100);
  });

  it("descripción no excede 400 caracteres", () => {
    const result = generateFallback({ ...BASE, description: "X".repeat(1000) });
    expect(result.description.length).toBeLessThanOrEqual(400);
  });

  it("variation1 tiene título y descripción", () => {
    const result = generateFallback(BASE);
    expect(result.variation1.title.length).toBeGreaterThan(0);
    expect(result.variation1.description.length).toBeGreaterThan(0);
  });

  it("variation2 tiene título y descripción", () => {
    const result = generateFallback(BASE);
    expect(result.variation2.title.length).toBeGreaterThan(0);
    expect(result.variation2.description.length).toBeGreaterThan(0);
  });

  it("funciona sin tallas (sizes vacío)", () => {
    const result = generateFallback({ ...BASE, sizes: "" });
    expect(result.title).toBeTruthy();
    expect(result.description).toBeTruthy();
  });

  it("las tres variaciones son distintas entre sí", () => {
    const result = generateFallback(BASE);
    expect(result.title).not.toBe(result.variation1.title);
    expect(result.title).not.toBe(result.variation2.title);
    expect(result.variation1.title).not.toBe(result.variation2.title);
  });
});
