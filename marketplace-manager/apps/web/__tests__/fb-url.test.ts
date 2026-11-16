import { describe, it, expect } from "vitest";
import { isValidFbUrl, isDuplicate } from "../lib/fb-url";

describe("isValidFbUrl", () => {
  it("acepta URL de Marketplace item", () => {
    expect(isValidFbUrl("https://www.facebook.com/marketplace/item/123456789")).toBe(true);
  });

  it("acepta URL de grupo de Facebook", () => {
    expect(isValidFbUrl("https://www.facebook.com/groups/mazatlan.disfraces/posts/999")).toBe(true);
  });

  it("acepta URL sin www", () => {
    expect(isValidFbUrl("https://facebook.com/marketplace/item/abc123")).toBe(true);
  });

  it("rechaza URL de otro dominio", () => {
    expect(isValidFbUrl("https://www.instagram.com/p/abc")).toBe(false);
  });

  it("rechaza URL de Facebook pero sin marketplace/item ni groups", () => {
    expect(isValidFbUrl("https://www.facebook.com/profile.php?id=123")).toBe(false);
  });

  it("rechaza string vacío", () => {
    expect(isValidFbUrl("")).toBe(false);
  });

  it("rechaza string que no es URL", () => {
    expect(isValidFbUrl("no-es-una-url")).toBe(false);
  });

  it("rechaza URL con protocolo ftp", () => {
    expect(isValidFbUrl("ftp://www.facebook.com/marketplace/item/123")).toBe(false);
  });

  it("rechaza subdominio falso de facebook", () => {
    expect(isValidFbUrl("https://evil.facebook.com.phishing.com/marketplace/item/1")).toBe(false);
  });
});

describe("isDuplicate", () => {
  const existing = [
    { productId: "prod-1", fbUrl: "https://www.facebook.com/marketplace/item/111" },
    { productId: "prod-2", fbUrl: "https://www.facebook.com/marketplace/item/222" },
  ];

  it("detecta duplicado exacto", () => {
    expect(
      isDuplicate(existing, "prod-1", "https://www.facebook.com/marketplace/item/111")
    ).toBe(true);
  });

  it("no es duplicado si distinto productId", () => {
    expect(
      isDuplicate(existing, "prod-9", "https://www.facebook.com/marketplace/item/111")
    ).toBe(false);
  });

  it("no es duplicado si distinta URL", () => {
    expect(
      isDuplicate(existing, "prod-1", "https://www.facebook.com/marketplace/item/999")
    ).toBe(false);
  });

  it("no es duplicado en lista vacía", () => {
    expect(isDuplicate([], "prod-1", "https://www.facebook.com/marketplace/item/1")).toBe(false);
  });

  it("no es duplicado cuando fbUrl es undefined", () => {
    const withUndefined = [{ productId: "prod-1" }];
    expect(
      isDuplicate(withUndefined, "prod-1", "https://www.facebook.com/marketplace/item/1")
    ).toBe(false);
  });
});
