import { describe, it, expect } from "vitest";
import { findColumn, mapRow, rowSchema, normalizeRow, COLUMN_MAP } from "../lib/csv-import";

describe("findColumn", () => {
  it("encuentra columna con nombre exacto", () => {
    expect(findColumn(["sku", "title", "price"], ["sku", "SKU"])).toBe("sku");
  });

  it("es case-insensitive", () => {
    expect(findColumn(["SKU", "Titulo"], ["sku"])).toBe("SKU");
  });

  it("devuelve undefined si no hay match", () => {
    expect(findColumn(["foo", "bar"], ["sku", "SKU"])).toBeUndefined();
  });

  it("encuentra alias de columna (precio → price)", () => {
    expect(findColumn(["precio", "titulo"], COLUMN_MAP.price)).toBe("precio");
  });
});

describe("mapRow", () => {
  it("mapea columnas estándar", () => {
    const raw = { sku: "ABC-001", title: "Disfraz", price: "150", stock: "5" };
    const headers = ["sku", "title", "price", "stock"];
    const result = mapRow(raw, headers);
    expect(result.sku).toBe("ABC-001");
    expect(result.title).toBe("Disfraz");
    expect(result.price).toBe("150");
    expect(result.stock).toBe("5");
  });

  it("mapea columnas con nombres alternativos", () => {
    const raw = { SKU: "X-001", Título: "Bruja", Precio: "200" };
    const headers = ["SKU", "Título", "Precio"];
    const result = mapRow(raw, headers);
    expect(result.sku).toBe("X-001");
    expect(result.title).toBe("Bruja");
    expect(result.price).toBe("200");
  });

  it("deja undefined para columnas faltantes", () => {
    const raw = { sku: "X-001", title: "Test" };
    const result = mapRow(raw, ["sku", "title"]);
    expect(result.price).toBeUndefined();
    expect(result.stock).toBeUndefined();
  });
});

describe("rowSchema", () => {
  it("valida fila correcta", () => {
    const result = rowSchema.safeParse({ sku: "A-001", title: "Disfraz", price: "150" });
    expect(result.success).toBe(true);
  });

  it("rechaza sku vacío", () => {
    const result = rowSchema.safeParse({ sku: "", title: "Disfraz", price: "150" });
    expect(result.success).toBe(false);
  });

  it("rechaza precio 0", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "0" });
    expect(result.success).toBe(false);
  });

  it("rechaza precio negativo", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "-10" });
    expect(result.success).toBe(false);
  });

  it("rechaza precio no numérico", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "abc" });
    expect(result.success).toBe(false);
  });

  it("acepta stock opcional vacío", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", stock: "" });
    expect(result.success).toBe(true);
  });

  it("rechaza stock negativo", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", stock: "-1" });
    expect(result.success).toBe(false);
  });

  it("rechaza salePrice no numérico (texto)", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", salePrice: "abc" });
    expect(result.success).toBe(false);
  });

  it("rechaza salePrice igual al precio", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", salePrice: "100" });
    expect(result.success).toBe(false);
  });

  it("rechaza salePrice mayor al precio", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", salePrice: "150" });
    expect(result.success).toBe(false);
  });

  it("acepta salePrice menor al precio", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", salePrice: "80" });
    expect(result.success).toBe(true);
  });

  it("acepta salePrice vacío (sin oferta)", () => {
    const result = rowSchema.safeParse({ sku: "A", title: "T", price: "100", salePrice: "" });
    expect(result.success).toBe(true);
  });
});

describe("normalizeRow", () => {
  it("normaliza valores correctamente", () => {
    const validated = { sku: " ABC ", title: " Disfraz ", price: "150.50", salePrice: "120", stock: "10" };
    const mapped = { description: " Descripción ", category: " Disfraces " };
    const result = normalizeRow(validated, mapped);

    expect(result.sku).toBe("ABC");
    expect(result.title).toBe("Disfraz");
    expect(result.price).toBe(150.5);
    expect(result.salePrice).toBe(120);
    expect(result.category).toBe("Disfraces");
    expect(result.stock).toBe(10);
    expect(result.status).toBe("ACTIVE");
  });

  it("usa 'General' cuando no hay categoría", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, {});
    expect(result.category).toBe("General");
  });

  it("usa descripción vacía cuando no hay descripción", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, {});
    expect(result.description).toBe("");
  });

  it("salePrice es null cuando no viene", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, {});
    expect(result.salePrice).toBeNull();
  });

  it("stock es 0 cuando no viene", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, {});
    expect(result.stock).toBe(0);
  });

  it("season se normaliza (halloween → Halloween)", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, { season: "halloween" });
    expect(result.season).toBe("Halloween");
  });

  it("season vacía se normaliza a 'General'", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, {});
    expect(result.season).toBe("General");
  });

  it("columna 'temporada' se mapea como season (alias español)", () => {
    const raw = { sku: "X-001", title: "Test", price: "100", temporada: "Navidad" };
    const headers = ["sku", "title", "price", "temporada"];
    const mapped = mapRow(raw, headers);
    expect(mapped.season).toBe("Navidad");
  });

  it("condition='used' se normaliza a 'used'", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, { condition: "used" });
    expect(result.condition).toBe("used");
  });

  it("condition='usado' (español) se normaliza a 'used'", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, { condition: "usado" });
    expect(result.condition).toBe("used");
  });

  it("condition='USADO' (mayúsculas) se normaliza a 'used'", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, { condition: "USADO" });
    expect(result.condition).toBe("used");
  });

  it("sin condition se usa default 'new'", () => {
    const result = normalizeRow({ sku: "A", title: "T", price: "50" }, {});
    expect(result.condition).toBe("new");
  });

  it("columna 'estado_producto' se mapea como condition", () => {
    const raw = { sku: "X-001", title: "Test", price: "100", estado_producto: "usado" };
    const headers = ["sku", "title", "price", "estado_producto"];
    const mapped = mapRow(raw, headers);
    expect(mapped.condition).toBe("usado");
  });
});
