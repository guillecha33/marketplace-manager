import { describe, it, expect } from "vitest";
import { detectSeason, buildSkuPreview, generateTags } from "../lib/tags";

describe("detectSeason", () => {
  it("detecta Halloween", () => {
    expect(detectSeason("Disfraz de catrina")).toBe("Halloween");
    expect(detectSeason("terror de halloween")).toBe("Halloween");
    expect(detectSeason("día de muertos")).toBe("Halloween");
  });
  it("detecta Navidad", () => {
    expect(detectSeason("Disfraz navideño")).toBe("Navidad");
    expect(detectSeason("christmas santa")).toBe("Navidad");
  });
  it("detecta otras temporadas", () => {
    expect(detectSeason("carnaval veneciano")).toBe("Carnaval");
    expect(detectSeason("hada de primavera")).toBe("Primavera");
    expect(detectSeason("pirata de verano")).toBe("Verano");
  });
  it("devuelve General por defecto", () => {
    expect(detectSeason("Disfraz de pirata")).toBe("General");
    expect(detectSeason("")).toBe("General");
  });
});

describe("buildSkuPreview", () => {
  it("construye SKU con word-temporada-año", () => {
    const year = new Date().getFullYear();
    // "Disfraz de pirata" → primera palabra >= 3 chars es "Disfraz"
    const sku = buildSkuPreview("Disfraz de pirata", "", "Disfraces");
    expect(sku).toBe(`Disfraz-General-${year}`);
  });
  it("usa el seasonOverride si se proporciona", () => {
    const year = new Date().getFullYear();
    // Primera palabra >= 3 chars en "Disfraz de pirata" es "Disfraz"
    const sku = buildSkuPreview("Disfraz de pirata", "", "Disfraces", "Halloween");
    expect(sku).toBe(`Disfraz-Halloween-${year}`);
  });
  it("ignora seasonOverride 'General' y auto-detecta desde el texto", () => {
    const year = new Date().getFullYear();
    const sku = buildSkuPreview("catrina halloween", "", "Disfraces", "General");
    // seasonOverride "General" cae en auto-detect → catrina → Halloween
    expect(sku).toContain("Halloween");
    expect(sku).toContain(year.toString());
  });
  it("usa la categoría como fallback si no hay palabra válida", () => {
    const year = new Date().getFullYear();
    const sku = buildSkuPreview("123 456", "", "Disfraces");
    expect(sku).toBe(`Disfraces-General-${year}`);
  });
  it("se puede poner en mayúsculas", () => {
    const sku = buildSkuPreview("Disfraz de pirata", "", "Disfraces", "Halloween").toUpperCase();
    // Resultado: DISFRAZ-HALLOWEEN-YYYY
    expect(sku).toMatch(/^[A-ZÁÉÍÓÚÑÜ]+-HALLOWEEN-\d{4}$/);
  });
});

describe("generateTags", () => {
  it("incluye extraTags, categoría y audiencia", () => {
    const tags = generateTags("Bruja", "Disfraces", "adult", []);
    expect(tags).toContain("Disfraces Mary");
    expect(tags).toContain("Disfraces");
    expect(tags).toContain("Adulto");
  });
  it("extrae palabras relevantes del título", () => {
    const tags = generateTags("Disfraz de Catrina adulto", "Disfraces", "adult", ["M"]);
    expect(tags).toContain("Disfraz");
    expect(tags).toContain("Catrina");
  });
  it("no incluye palabras cortas de menos de 4 letras", () => {
    const tags = generateTags("De la paz", "Disfraces", "adult", []);
    // "De", "la", "paz" son < 4 letras, no deben aparecer como palabras del título
    const titleWords = tags.filter((t) => ["De", "la", "paz"].includes(t));
    expect(titleWords).toHaveLength(0);
  });
  it("no repite etiquetas (Set)", () => {
    const tags = generateTags("Disfraces Mary Adulto", "Disfraces", "adult", []);
    const unique = new Set(tags);
    expect(unique.size).toBe(tags.length);
  });
  it("limita a 20 etiquetas", () => {
    const tags = generateTags("uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince", "Disfraces", "adult", []);
    expect(tags.length).toBeLessThanOrEqual(20);
  });
  it("incluye tallas (excluyendo Única)", () => {
    const tags = generateTags("Bruja", "Disfraces", "adult", ["M", "L", "Única"]);
    expect(tags).toContain("M");
    expect(tags).toContain("L");
    expect(tags).not.toContain("Única");
  });
});
