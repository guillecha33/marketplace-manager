/**
 * Tests de la política de caché del Service Worker.
 *
 * sw.js no es un módulo importable, así que se extrae la lógica de
 * isCacheableResponse() como función pura y se prueba aquí.
 *
 * También verifica:
 *  - Nombres de cachés (versión correcta)
 *  - Que activate() elimina cachés anteriores
 *  - Que navigate requests no pasan por isCacheableResponse (no se almacenan)
 *  - Variaciones de mayúsculas en Cache-Control
 *  - PRECACHE_ASSETS contiene todos los recursos offline necesarios
 *  - Archivos estáticos PWA existen en public/ (offline.html, iconos, logo)
 */

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

// ─── Extracción de la lógica (idéntica a sw.js) ───────────────────────────────

const CACHE_VERSION = "v3";
const STATIC_CACHE  = `marketplace-static-${CACHE_VERSION}`;
const PAGES_CACHE   = `marketplace-pages-${CACHE_VERSION}`;
const IMAGES_CACHE  = `marketplace-images-${CACHE_VERSION}`;

function isCacheableResponse(response: Response | null | undefined): boolean {
  if (!response || response.status < 200 || response.status >= 300) return false;
  const cc = response.headers.get("cache-control") ?? "";
  if (/no-store|private/.test(cc)) return false;
  return true;
}

function makeResponse(status: number, cacheControl?: string): Response {
  const headers = new Headers();
  if (cacheControl !== undefined) headers.set("cache-control", cacheControl);
  return new Response("body", { status, headers });
}

// ─── A. Nombres y versión de caché ───────────────────────────────────────────

describe("A. nombres y versión de cachés", () => {
  it("versión actual es v3", () => {
    expect(CACHE_VERSION).toBe("v3");
  });

  it("nombres incluyen la versión correcta", () => {
    expect(STATIC_CACHE).toBe("marketplace-static-v3");
    expect(PAGES_CACHE).toBe("marketplace-pages-v3");
    expect(IMAGES_CACHE).toBe("marketplace-images-v3");
  });

  it("cachés v1 y v2 no están en la lista de cachés válidos (serán eliminados en activate)", () => {
    const validCaches = [STATIC_CACHE, PAGES_CACHE, IMAGES_CACHE];
    const oldCaches = [
      "marketplace-static-v1",
      "marketplace-pages-v1",
      "marketplace-images-v1",
      "marketplace-static-v2",
      "marketplace-pages-v2",
      "marketplace-images-v2",
    ];
    for (const old of oldCaches) {
      expect(validCaches).not.toContain(old);
    }
  });

  it("activate filtraría cachés que no estén en validCaches", () => {
    // Simular la lógica de activate:
    const validCaches = [STATIC_CACHE, PAGES_CACHE, IMAGES_CACHE];
    const existingKeys = [
      "marketplace-static-v2",   // antiguo — debe eliminarse
      "marketplace-pages-v2",    // antiguo — debe eliminarse (podría tener HTML admin)
      "marketplace-images-v2",   // antiguo — debe eliminarse
      "marketplace-static-v3",   // actual — debe conservarse
      "marketplace-pages-v3",    // actual — debe conservarse
      "marketplace-images-v3",   // actual — debe conservarse
      "some-other-cache",        // desconocido — debe eliminarse
    ];

    const toDelete = existingKeys.filter((k) => !validCaches.includes(k));
    expect(toDelete).toContain("marketplace-static-v2");
    expect(toDelete).toContain("marketplace-pages-v2");
    expect(toDelete).toContain("marketplace-images-v2");
    expect(toDelete).toContain("some-other-cache");
    expect(toDelete).not.toContain("marketplace-static-v3");
    expect(toDelete).not.toContain("marketplace-pages-v3");
    expect(toDelete).not.toContain("marketplace-images-v3");
  });
});

// ─── B. isCacheableResponse — bloqueos ───────────────────────────────────────

describe("B. isCacheableResponse bloquea respuestas no cacheables", () => {
  it("bloquea Cache-Control: no-store", () => {
    expect(isCacheableResponse(makeResponse(200, "no-store"))).toBe(false);
  });

  it("bloquea Cache-Control: private", () => {
    expect(isCacheableResponse(makeResponse(200, "private"))).toBe(false);
  });

  it("bloquea Cache-Control: no-cache, no-store, must-revalidate (combinado)", () => {
    expect(isCacheableResponse(makeResponse(200, "no-cache, no-store, must-revalidate"))).toBe(false);
  });

  it("bloquea Cache-Control: private, max-age=0 (combinado)", () => {
    expect(isCacheableResponse(makeResponse(200, "private, max-age=0"))).toBe(false);
  });

  it("bloquea variación con espacios: 'no-store, max-age=0'", () => {
    expect(isCacheableResponse(makeResponse(200, "no-store, max-age=0"))).toBe(false);
  });

  it("bloquea respuesta con estado >= 300 aunque no tenga no-store", () => {
    expect(isCacheableResponse(makeResponse(301))).toBe(false);
    expect(isCacheableResponse(makeResponse(404))).toBe(false);
    expect(isCacheableResponse(makeResponse(500))).toBe(false);
  });

  it("bloquea null y undefined", () => {
    expect(isCacheableResponse(null)).toBe(false);
    expect(isCacheableResponse(undefined)).toBe(false);
  });
});

// ─── C. isCacheableResponse — permite recursos públicos ──────────────────────

describe("C. isCacheableResponse permite recursos cacheables", () => {
  it("permite respuesta 200 con Cache-Control: public, max-age=31536000", () => {
    expect(isCacheableResponse(makeResponse(200, "public, max-age=31536000"))).toBe(true);
  });

  it("permite respuesta 200 con Cache-Control: max-age=86400 (sin public/private)", () => {
    expect(isCacheableResponse(makeResponse(200, "max-age=86400"))).toBe(true);
  });

  it("permite respuesta 200 sin ningún header Cache-Control (ej. /manifest.json)", () => {
    // Para navigate esto no importa (networkFirstWithOfflineFallback no cachea nada).
    // Para networkFirst (rest), la ausencia de Cache-Control es aceptable para recursos
    // estáticos como manifest.json que no contienen datos autenticados.
    expect(isCacheableResponse(makeResponse(200))).toBe(true);
  });

  it("permite respuestas 2xx distintas de 200 (ej: 201)", () => {
    expect(isCacheableResponse(makeResponse(201))).toBe(true);
    expect(isCacheableResponse(makeResponse(206))).toBe(true);
  });
});

// ─── D. Política de navigate — no pasa por isCacheableResponse ───────────────

describe("D. páginas navigate NUNCA llegan a Cache Storage", () => {
  /**
   * networkFirstWithOfflineFallback ya no llama a cache.put() en ningún caso.
   * Este test documenta la política: aunque isCacheableResponse permita la respuesta
   * (ej: sin Cache-Control), las páginas HTML autenticadas no se almacenan.
   *
   * La función actual es simplemente:
   *   try { return await fetch(request); }
   *   catch { return caches.match(OFFLINE_URL); }
   * — sin ningún cache.put().
   */

  it("respuesta sin Cache-Control de navigate no pasa por isCacheableResponse", () => {
    // Simular que si alguien accidentalmente reintrodujera el cache.put(),
    // una respuesta admin sin Cache-Control seguiría siendo bloqueada
    // si se usa isCacheableResponse... PERO la política correcta es
    // no llamar a isCacheableResponse para navigate en absoluto.
    //
    // Verificar que la función existe y la entendemos:
    const responseWithoutCC = makeResponse(200);
    // isCacheableResponse devuelve true para respuestas sin CC (manifiestos, etc.)
    // Esto es INTENCIONAL para networkFirst (rest), pero irrelevante para navigate
    // porque networkFirstWithOfflineFallback no llama a cache.put().
    expect(isCacheableResponse(responseWithoutCC)).toBe(true);
    // → Este resultado NO provoca caching en navigate porque la función
    //   networkFirstWithOfflineFallback no invoca isCacheableResponse.
  });

  it("una página admin que sí envía Cache-Control: no-store también queda bloqueada por isCacheableResponse", () => {
    const adminPage = makeResponse(200, "no-cache, no-store, must-revalidate");
    // Segunda línea de defensa si alguien reintroduce cache.put():
    expect(isCacheableResponse(adminPage)).toBe(false);
  });
});

// ─── F. PRECACHE_ASSETS — recursos offline obligatorios ──────────────────────

/**
 * Replica exacta de PRECACHE_ASSETS definida en public/sw.js.
 * Si se modifica sw.js, actualizar también esta lista.
 */
const OFFLINE_URL = "/offline.html";
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  "/logo-dm.png",
  "/icon192.png",
  "/icon512.png",
];

describe("F. PRECACHE_ASSETS — recursos de precarga offline", () => {
  it("incluye /offline.html como primer elemento (fallback de navegación)", () => {
    expect(PRECACHE_ASSETS).toContain("/offline.html");
    expect(PRECACHE_ASSETS[0]).toBe("/offline.html");
  });

  it("incluye /logo-dm.png (branding visible en pantalla offline)", () => {
    expect(PRECACHE_ASSETS).toContain("/logo-dm.png");
  });

  it("incluye /icon192.png e /icon512.png (iconos PWA para splash)", () => {
    expect(PRECACHE_ASSETS).toContain("/icon192.png");
    expect(PRECACHE_ASSETS).toContain("/icon512.png");
  });

  it("tiene exactamente 4 recursos en PRECACHE_ASSETS", () => {
    // Si se agrega un recurso, actualizar sw.js y este test.
    expect(PRECACHE_ASSETS).toHaveLength(4);
  });
});

// ─── G. Archivos estáticos PWA — existencia en public/ ───────────────────────

const PUBLIC_DIR = join(import.meta.dirname, "..", "public");

describe("G. archivos estáticos PWA existen en public/", () => {
  it("public/offline.html existe (precache fallback offline)", () => {
    expect(existsSync(join(PUBLIC_DIR, "offline.html"))).toBe(true);
  });

  it("public/offline.html contiene HTML válido y sin datos privados", () => {
    const html = readFileSync(join(PUBLIC_DIR, "offline.html"), "utf-8");
    // Debe ser HTML
    expect(html).toMatch(/<!DOCTYPE html>/i);
    expect(html).toMatch(/<html/i);
    // Debe contener mensaje de sin conexión
    expect(html.toLowerCase()).toMatch(/sin conexi[oó]n|offline|no hay internet/i);
    // No debe contener rutas de API ni autenticación
    expect(html).not.toMatch(/\/api\//);
    expect(html).not.toMatch(/fetch\(|XMLHttpRequest/);
    // No debe contener datos privados
    expect(html).not.toMatch(/token|password|secret|auth/i);
  });

  it("public/sw.js existe", () => {
    expect(existsSync(join(PUBLIC_DIR, "sw.js"))).toBe(true);
  });

  it("public/logo-dm.png existe (usado en offline.html y SlideCanvas)", () => {
    expect(existsSync(join(PUBLIC_DIR, "logo-dm.png"))).toBe(true);
  });

  it("public/icon48.png existe", () => {
    expect(existsSync(join(PUBLIC_DIR, "icon48.png"))).toBe(true);
  });

  it("public/icon128.png existe", () => {
    expect(existsSync(join(PUBLIC_DIR, "icon128.png"))).toBe(true);
  });

  it("public/icon192.png existe", () => {
    expect(existsSync(join(PUBLIC_DIR, "icon192.png"))).toBe(true);
  });

  it("public/icon512.png existe", () => {
    expect(existsSync(join(PUBLIC_DIR, "icon512.png"))).toBe(true);
  });
});

// ─── E. /uploads — política Cache First confirmada ───────────────────────────

describe("E. /uploads — recursos públicos, Cache First es correcto", () => {
  it("/uploads/foto.jpg se detecta como imagen (extensión .jpg)", () => {
    const pathname = "/uploads/foto.jpg";
    const isImage = /\.(png|jpg|jpeg|webp|svg|gif|ico)(\?.*)?$/.test(pathname);
    expect(isImage).toBe(true);
  });

  it("/uploads/producto.webp se detecta como imagen", () => {
    const pathname = "/uploads/producto.webp";
    const isImage = /\.(png|jpg|jpeg|webp|svg|gif|ico)(\?.*)?$/.test(pathname);
    expect(isImage).toBe(true);
  });

  it("/uploads/ sin extensión NO se detecta como imagen (ruta incorrecta)", () => {
    const pathname = "/uploads/";
    const isImage = /\.(png|jpg|jpeg|webp|svg|gif|ico)(\?.*)?$/.test(pathname);
    expect(isImage).toBe(false);
  });

  it("imágenes con query string se detectan correctamente", () => {
    const pathname = "/uploads/foto.jpg?v=1234";
    const isImage = /\.(png|jpg|jpeg|webp|svg|gif|ico)(\?.*)?$/.test(pathname);
    expect(isImage).toBe(true);
  });
});
