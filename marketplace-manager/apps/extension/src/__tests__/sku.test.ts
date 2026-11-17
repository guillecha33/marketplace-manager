import { describe, it, expect } from "vitest";
import { generateFbSku, generateTags, detectSeason } from "../lib/sku";

const YEAR = 2026;

describe("detectSeason", () => {
  it("detecta Halloween", () => {
    expect(detectSeason("disfraz de halloween")).toBe("Halloween");
    expect(detectSeason("catrina elegante")).toBe("Halloween");
    expect(detectSeason("día de muertos")).toBe("Halloween");
  });

  it("detecta Navidad", () => {
    expect(detectSeason("disfraz navideño")).toBe("Navidad");
    expect(detectSeason("traje de navidad")).toBe("Navidad");
  });

  it("detecta Carnaval", () => {
    expect(detectSeason("disfraz de carnaval")).toBe("Carnaval");
  });

  it("detecta Primavera", () => {
    expect(detectSeason("colección primavera")).toBe("Primavera");
  });

  it("detecta Verano", () => {
    expect(detectSeason("ropa de verano")).toBe("Verano");
  });

  it("retorna General cuando no hay coincidencia", () => {
    expect(detectSeason("disfraz de superhéroe")).toBe("General");
  });
});

describe("generateFbSku", () => {
  it("formato PalabraClave-Temporada-Año", () => {
    const sku = generateFbSku(
      { title: "Disfraz de Catrina", description: "Para Halloween", category: "Disfraces" },
      YEAR
    );
    expect(sku).toBe("Disfraz-Halloween-2026");
  });

  it("usa categoría como fallback cuando el título tiene palabras cortas", () => {
    const sku = generateFbSku(
      { title: "El Al", description: "", category: "Accesorios" },
      YEAR
    );
    expect(sku).toContain("Accesorios");
  });

  it("ignora palabras puramente numéricas", () => {
    const sku = generateFbSku(
      { title: "123 456 Bruja", description: "", category: "Disfraces" },
      YEAR
    );
    expect(sku).toMatch(/^Bruja-/);
  });

  it("temporada General por defecto", () => {
    const sku = generateFbSku(
      { title: "Superhéroe", description: "", category: "Disfraces" },
      YEAR
    );
    expect(sku).toBe("Superhéroe-General-2026");
  });
});

describe("generateTags", () => {
  it("incluye las etiquetas extra por defecto", () => {
    const tags = generateTags("Disfraz Catrina", "Disfraces");
    expect(tags).toContain("Disfraces Mary");
    expect(tags).toContain("Mazatlán");
  });

  it("incluye la categoría", () => {
    const tags = generateTags("Disfraz Catrina", "Disfraces");
    expect(tags).toContain("Disfraces");
  });

  it("incluye palabras del título de longitud >= 4", () => {
    const tags = generateTags("Disfraz Catrina", "Disfraces");
    expect(tags).toContain("Disfraz");
    expect(tags).toContain("Catrina");
  });

  it("excluye palabras muy cortas (< 4 chars)", () => {
    const tags = generateTags("El Al De Disfraz", "Disfraces");
    expect(tags).not.toContain("El");
    expect(tags).not.toContain("Al");
    expect(tags).not.toContain("De");
  });

  it("no excede 20 etiquetas", () => {
    const longTitle = "Palabra ".repeat(30);
    const tags = generateTags(longTitle, "Disfraces");
    expect(tags.length).toBeLessThanOrEqual(20);
  });

  it("elimina duplicados", () => {
    const tags = generateTags("Disfraces Disfraces", "Disfraces");
    const unique = new Set(tags);
    expect(unique.size).toBe(tags.length);
  });

  it("acepta etiquetas extra personalizadas", () => {
    const tags = generateTags("Bruja", "Halloween", ["MiTienda", "México"]);
    expect(tags).toContain("MiTienda");
    expect(tags).toContain("México");
  });
});
