import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock de Prisma ────────────────────────────────────────────────────────────
const mockDb = {
  product: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  productVariant: {
    create: vi.fn(),
  },
  productImage: {
    create: vi.fn(),
  },
};
vi.mock("@/lib/db", () => ({ db: mockDb }));

const { createQuickProduct, attachImageToProduct, quickProductSchema, normalizeSeason } = await import(
  "../lib/product-service"
);

describe("quickProductSchema", () => {
  it("acepta un input mínimo válido", () => {
    const result = quickProductSchema.safeParse({
      title: "Bruja",
      sizes: ["M"],
      price: 299,
    });
    expect(result.success).toBe(true);
  });

  it("aplica defaults: audience=adult, stock=1, condition=new", () => {
    const data = quickProductSchema.parse({ title: "Bruja", sizes: ["M"], price: 299 });
    expect(data.audience).toBe("adult");
    expect(data.stock).toBe(1);
    expect(data.condition).toBe("new");
  });

  it("rechaza título vacío", () => {
    const result = quickProductSchema.safeParse({ title: "", sizes: ["M"], price: 299 });
    expect(result.success).toBe(false);
  });

  it("rechaza precio negativo", () => {
    const result = quickProductSchema.safeParse({ title: "X", sizes: ["M"], price: -10 });
    expect(result.success).toBe(false);
  });

  it("acepta precio 0 (precio pendiente)", () => {
    const result = quickProductSchema.safeParse({ title: "X", sizes: ["M"], price: 0 });
    expect(result.success).toBe(true);
  });

  it("acepta campo tags", () => {
    const data = quickProductSchema.parse({ title: "X", sizes: ["M"], price: 100, tags: "halloween, adulto" });
    expect(data.tags).toBe("halloween, adulto");
  });

  it("acepta SKU sugerido por el cliente", () => {
    const data = quickProductSchema.parse({ title: "X", sizes: ["M"], price: 100, sku: "PIRATA-HALLOWEEN-2026" });
    expect(data.sku).toBe("PIRATA-HALLOWEEN-2026");
  });

  it("rechaza array de tallas vacío", () => {
    const result = quickProductSchema.safeParse({ title: "X", sizes: [], price: 299 });
    expect(result.success).toBe(false);
  });
});

describe("createQuickProduct", () => {
  beforeEach(() => vi.clearAllMocks());

  it("crea producto y variantes", async () => {
    mockDb.product.findUnique.mockResolvedValue(null); // SKU disponible
    mockDb.product.create.mockResolvedValue({
      id: "prod-1",
      sku: "Bruja-General-2026",
      title: "Bruja",
    });
    mockDb.productVariant.create
      .mockResolvedValueOnce({ id: "var-1" })
      .mockResolvedValueOnce({ id: "var-2" });

    const result = await createQuickProduct({
      title: "Bruja",
      audience: "adult",
      sizes: ["M", "L"],
      price: 299,
      stock: 1,
      condition: "new",
      description: "",
      category: "Disfraces",
      status: "DRAFT",
    });

    expect(result.productId).toBe("prod-1");
    expect(result.variantIds).toHaveLength(2);
    expect(mockDb.productVariant.create).toHaveBeenCalledTimes(2);
  });

  it("agrega sufijo numérico si el SKU ya existe", async () => {
    mockDb.product.findUnique
      .mockResolvedValueOnce({ id: "existing" }) // SKU base existe
      .mockResolvedValueOnce(null);               // SKU-1 está libre
    mockDb.product.create.mockResolvedValue({ id: "prod-2", sku: "Bruja-General-2026-1", title: "Bruja" });
    mockDb.productVariant.create.mockResolvedValue({ id: "var-1" });

    const result = await createQuickProduct({
      title: "Bruja",
      audience: "adult",
      sizes: ["M"],
      price: 299,
      stock: 1,
      condition: "new",
      description: "",
      category: "Disfraces",
      status: "DRAFT",
    });

    expect(result.productId).toBe("prod-2");
    // findUnique fue llamado al menos dos veces buscando un SKU libre
    expect(mockDb.product.findUnique.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("guarda tags en el producto", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const capturedCreate = vi.fn().mockResolvedValue({ id: "prod-t", sku: "Bruja-General-2026", title: "Bruja" });
    mockDb.product.create = capturedCreate;
    mockDb.productVariant.create.mockResolvedValue({ id: "var-1" });

    await createQuickProduct({
      title: "Bruja",
      audience: "adult",
      sizes: ["M"],
      price: 299,
      stock: 1,
      condition: "new",
      description: "",
      tags: "halloween, disfraces, adulto",
      category: "Disfraces",
      status: "DRAFT",
    });

    expect(capturedCreate.mock.calls[0][0].data.tags).toBe("halloween, disfraces, adulto");
  });

  it("fuerza DRAFT cuando precio es 0", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    const capturedCreate = vi.fn().mockResolvedValue({ id: "prod-p", sku: "Bruja-General-2026", title: "Bruja" });
    mockDb.product.create = capturedCreate;
    mockDb.productVariant.create.mockResolvedValue({ id: "var-1" });

    await createQuickProduct({
      title: "Bruja",
      audience: "adult",
      sizes: ["M"],
      price: 0,
      stock: 1,
      condition: "new",
      description: "",
      category: "Disfraces",
      status: "ACTIVE",
    });

    expect(capturedCreate.mock.calls[0][0].data.status).toBe("DRAFT");
  });

  it("usa SKU sugerido por el cliente", async () => {
    mockDb.product.findUnique.mockResolvedValue(null); // SKU disponible
    const capturedCreate = vi.fn().mockResolvedValue({ id: "prod-s", sku: "PIRATA-HALLOWEEN-2026", title: "Pirata" });
    mockDb.product.create = capturedCreate;
    mockDb.productVariant.create.mockResolvedValue({ id: "var-1" });

    const result = await createQuickProduct({
      title: "Pirata",
      audience: "adult",
      sizes: ["M"],
      price: 299,
      stock: 1,
      condition: "new",
      description: "",
      sku: "PIRATA-HALLOWEEN-2026",
      category: "Disfraces",
      status: "DRAFT",
    });

    expect(result.sku).toBe("PIRATA-HALLOWEEN-2026");
    expect(capturedCreate.mock.calls[0][0].data.sku).toBe("PIRATA-HALLOWEEN-2026");
  });

  it("detecta temporada Halloween", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    mockDb.product.create.mockResolvedValue({
      id: "prod-3",
      sku: "Catrina-Halloween-2026",
      title: "Catrina",
    });
    mockDb.productVariant.create.mockResolvedValue({ id: "var-1" });

    const result = await createQuickProduct({
      title: "Catrina",
      audience: "adult",
      sizes: ["M"],
      price: 350,
      stock: 1,
      condition: "new",
      description: "Disfraz de catrina para halloween",
      category: "Disfraces",
      status: "DRAFT",
    });

    expect(result.sku).toContain("Halloween");
  });

  it("incluye etiqueta de audiencia en las tallas", async () => {
    mockDb.product.findUnique.mockResolvedValue(null);
    mockDb.product.create.mockResolvedValue({ id: "prod-4", sku: "Hada-General-2026", title: "Hada" });
    const capturedVariant = vi.fn().mockResolvedValue({ id: "var-1" });
    mockDb.productVariant.create = capturedVariant;

    await createQuickProduct({
      title: "Hada",
      audience: "child",
      sizes: ["4"],
      price: 199,
      stock: 2,
      condition: "new",
      description: "",
      category: "Disfraces",
      status: "DRAFT",
    });

    const callArg = capturedVariant.mock.calls[0][0];
    expect(callArg.data.size).toContain("Niño");
  });
});

describe("attachImageToProduct", () => {
  beforeEach(() => vi.clearAllMocks());

  it("crea registro de imagen y retorna id", async () => {
    mockDb.productImage.create.mockResolvedValue({ id: "img-1" });

    const id = await attachImageToProduct("prod-1", "/uploads/prod-1/foto.jpg", 0, true);

    expect(id).toBe("img-1");
    expect(mockDb.productImage.create).toHaveBeenCalledWith({
      data: {
        productId: "prod-1",
        url: "/uploads/prod-1/foto.jpg",
        order: 0,
        isCover: true,
      },
    });
  });
});

describe("normalizeSeason", () => {
  it("capitaliza primera letra y pone el resto en minúsculas", () => {
    expect(normalizeSeason("halloween")).toBe("Halloween");
  });

  it("normaliza varias palabras", () => {
    expect(normalizeSeason("dia de muertos")).toBe("Dia De Muertos");
  });

  it("trim de espacios extremos", () => {
    expect(normalizeSeason("  Navidad  ")).toBe("Navidad");
  });

  it("string vacío → 'General'", () => {
    expect(normalizeSeason("")).toBe("General");
  });

  it("solo espacios → 'General'", () => {
    expect(normalizeSeason("   ")).toBe("General");
  });

  it("ya capitalizado correctamente → sin cambios", () => {
    expect(normalizeSeason("Halloween")).toBe("Halloween");
  });

  it("todo mayúsculas → normaliza a Title Case", () => {
    expect(normalizeSeason("HALLOWEEN")).toBe("Halloween");
  });
});
