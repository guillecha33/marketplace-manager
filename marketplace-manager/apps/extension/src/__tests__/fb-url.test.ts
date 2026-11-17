import { describe, it, expect } from "vitest";
import { isValidFbUrl, isDuplicate } from "../lib/fb-url";

describe("isValidFbUrl (extensión)", () => {
  it("acepta marketplace/item", () => {
    expect(isValidFbUrl("https://www.facebook.com/marketplace/item/123")).toBe(true);
  });

  it("acepta groups", () => {
    expect(isValidFbUrl("https://www.facebook.com/groups/mazatlan/posts/1")).toBe(true);
  });

  it("rechaza otros dominios", () => {
    expect(isValidFbUrl("https://twitter.com/marketplace/item/1")).toBe(false);
  });

  it("rechaza URL vacía", () => {
    expect(isValidFbUrl("")).toBe(false);
  });
});

describe("isDuplicate (extensión)", () => {
  it("detecta duplicado", () => {
    const list = [{ productId: "p1", fbUrl: "https://www.facebook.com/marketplace/item/1" }];
    expect(isDuplicate(list, "p1", "https://www.facebook.com/marketplace/item/1")).toBe(true);
  });

  it("no es duplicado con otro productId", () => {
    const list = [{ productId: "p1", fbUrl: "https://www.facebook.com/marketplace/item/1" }];
    expect(isDuplicate(list, "p2", "https://www.facebook.com/marketplace/item/1")).toBe(false);
  });
});
