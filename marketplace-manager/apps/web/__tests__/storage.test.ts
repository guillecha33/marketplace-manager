/**
 * Tests del módulo de almacenamiento de imágenes.
 *
 * LocalDriver se prueba con un directorio temporal real.
 * SpacesDriver se prueba con mocks (no requiere credenciales reales).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { tmpdir } from "os";
import { join } from "path";
import { mkdir, rm, readdir } from "fs/promises";
import { LocalDriver } from "../lib/storage/local-driver";

// ── LocalDriver ────────────────────────────────────────────────────────────────

describe("LocalDriver", () => {
  let tmpDir: string;
  let driver: LocalDriver;
  const originalEnv = process.env;

  beforeEach(async () => {
    tmpDir = join(tmpdir(), `storage-test-${Date.now()}`);
    await mkdir(tmpDir, { recursive: true });
    process.env = { ...originalEnv, UPLOAD_DIR: tmpDir, UPLOAD_BASE_URL: "/uploads" };
    driver = new LocalDriver();
  });

  afterEach(async () => {
    process.env = originalEnv;
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("sube un archivo y devuelve url y key correctos", async () => {
    const buffer = Buffer.from("fake-image-data");
    const { url, key } = await driver.upload({
      buffer,
      productId: "prod-123",
      filename: "foto.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    expect(url).toMatch(/^\/uploads\/prod-123\//);
    expect(key).toMatch(/^prod-123\//);
    expect(key).toContain("foto.jpg");
  });

  it("crea el directorio del producto si no existe", async () => {
    const buffer = Buffer.from("data");
    await driver.upload({
      buffer,
      productId: "nuevo-prod",
      filename: "img.png",
      mimeType: "image/png",
      order: 0,
    });

    const files = await readdir(join(tmpDir, "nuevo-prod"));
    expect(files).toHaveLength(1);
  });

  it("sanitiza el nombre del archivo", async () => {
    const { key } = await driver.upload({
      buffer: Buffer.from("x"),
      productId: "p1",
      filename: "mi foto con espacios!.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });
    expect(key).not.toContain(" ");
    expect(key).not.toContain("!");
  });

  it("añade timestamp y order al nombre para evitar colisiones", async () => {
    const opts = { buffer: Buffer.from("x"), productId: "p1", mimeType: "image/jpeg" };
    const { key: k1 } = await driver.upload({ ...opts, filename: "a.jpg", order: 0 });
    const { key: k2 } = await driver.upload({ ...opts, filename: "a.jpg", order: 1 });
    expect(k1).not.toBe(k2);
  });

  it("elimina el archivo con delete(key)", async () => {
    const { key } = await driver.upload({
      buffer: Buffer.from("bye"),
      productId: "del-test",
      filename: "del.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });

    // Verificar que existe
    const before = await readdir(join(tmpDir, "del-test"));
    expect(before).toHaveLength(1);

    await driver.delete(key);

    const after = await readdir(join(tmpDir, "del-test"));
    expect(after).toHaveLength(0);
  });

  it("delete() no lanza si el archivo no existe", async () => {
    await expect(driver.delete("no-existe/foto.jpg")).resolves.toBeUndefined();
  });

  it("usa /uploads como base URL por defecto cuando UPLOAD_BASE_URL no está definida", async () => {
    delete process.env["UPLOAD_BASE_URL"];
    const d = new LocalDriver();
    const { url } = await d.upload({
      buffer: Buffer.from("x"),
      productId: "p2",
      filename: "f.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });
    expect(url).toMatch(/^\/uploads\//);
  });

  it("respeta UPLOAD_BASE_URL personalizada (URL absoluta)", async () => {
    process.env["UPLOAD_BASE_URL"] = "https://manager.disfracesmary.com/uploads";
    const d = new LocalDriver();
    const { url } = await d.upload({
      buffer: Buffer.from("x"),
      productId: "p3",
      filename: "f.jpg",
      mimeType: "image/jpeg",
      order: 0,
    });
    expect(url).toMatch(/^https:\/\/manager\.disfracesmary\.com\/uploads\//);
  });
});

// ── getStorageDriver factory ───────────────────────────────────────────────────

import { getStorageDriver, _resetStorageDriver } from "../lib/storage";
import { SpacesDriver } from "../lib/storage/spaces-driver";

describe("getStorageDriver factory", () => {
  const originalEnv = process.env;

  beforeEach(() => { _resetStorageDriver(); });
  afterEach(() => { process.env = originalEnv; _resetStorageDriver(); });

  it("devuelve LocalDriver cuando DO_SPACES_KEY no está definida", () => {
    process.env = { ...originalEnv };
    delete process.env["DO_SPACES_KEY"];
    delete process.env["STORAGE_DRIVER"];
    expect(getStorageDriver()).toBeInstanceOf(LocalDriver);
  });

  it("devuelve SpacesDriver cuando DO_SPACES_KEY está definida", () => {
    process.env = { ...originalEnv, DO_SPACES_KEY: "fake-key" };
    expect(getStorageDriver()).toBeInstanceOf(SpacesDriver);
  });

  it("devuelve SpacesDriver cuando STORAGE_DRIVER=spaces", () => {
    process.env = { ...originalEnv, STORAGE_DRIVER: "spaces", DO_SPACES_KEY: "k" };
    expect(getStorageDriver()).toBeInstanceOf(SpacesDriver);
  });

  it("retorna la misma instancia en llamadas consecutivas (singleton)", () => {
    delete process.env["DO_SPACES_KEY"];
    const a = getStorageDriver();
    const b = getStorageDriver();
    expect(a).toBe(b);
  });
});
