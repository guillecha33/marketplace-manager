import { useState } from "react";
import type { Product, Draft, Group, PublishResult } from "../types";
import { confirmListing } from "../api";
import { IconCopy, IconCheck, IconExternalLink, IconInsert } from "./Icons";

// ─── Generación de etiquetas y SKU ──────────────────────────────────────────

function generateTags(product: Product, draft: Draft | null): string[] {
  const title = draft?.title ?? product.title;
  const words = title
    .split(/[\s|,\-\/🌟✨🎭🎉🚀📦📲💰📏⭐🎪🎨]+/)
    .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, "").trim())
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  const tags = [
    "Disfraces Mary",
    "Mazatlán",
    product.category,
    ...words,
  ].filter(Boolean) as string[];

  return [...new Set(tags)].slice(0, 20);
}

function generateFbSku(product: Product): string {
  const word =
    product.title
      .split(/[\s|,\-\/]+/)
      .map((w) => w.replace(/[^\wáéíóúñüÁÉÍÓÚÑÜ]/g, ""))
      .find((w) => w.length >= 3 && !/^\d+$/.test(w)) ?? product.category;

  const text = (product.title + " " + product.description).toLowerCase();
  let season = "General";
  if (text.includes("halloween") || text.includes("muertos") || text.includes("catrina"))
    season = "Halloween";
  else if (text.includes("navidad") || text.includes("navideño")) season = "Navidad";
  else if (text.includes("carnaval")) season = "Carnaval";
  else if (text.includes("primavera")) season = "Primavera";
  else if (text.includes("verano")) season = "Verano";

  return `${word}-${season}-${new Date().getFullYear()}`;
}

// ─── Función autocontenida inyectada en la página de Facebook ───────────────
// IMPORTANTE: no puede referenciar nada del scope externo.

async function injectFillAll(data: {
  title: string;
  price: string;
  description: string;
  sku: string;
}): Promise<{ ok: boolean; results: Record<string, string> & { tagCoords?: { x: number; y: number } } }> {
  const r: Record<string, string> & { tagCoords?: { x: number; y: number } } = {};

  function delay(ms: number) {
    return new Promise<void>((res) => setTimeout(res, ms));
  }

  // Llena input/textarea disparando beforeinput+input que React escucha
  function fill(el: HTMLInputElement | HTMLTextAreaElement, val: string) {
    el.focus();
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(0, el.value.length);
    else el.select();

    if (!document.execCommand("insertText", false, val)) {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
    }
  }

  // Espera que aparezca un elemento en el DOM
  function waitForEl(selector: string, timeout = 3000): Promise<Element | null> {
    return new Promise((resolve) => {
      const existing = document.querySelector(selector);
      if (existing) return resolve(existing);
      const obs = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) { obs.disconnect(); resolve(el); }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => { obs.disconnect(); resolve(null); }, timeout);
    });
  }

  // Busca un input cerca de un texto de etiqueta
  function inputNearText(text: string): HTMLInputElement | null {
    // 1. aria-label
    const byAria = Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
      (el) => (el.getAttribute("aria-label") ?? "").toLowerCase().includes(text.toLowerCase())
    );
    if (byAria) return byAria;

    // 2. <label> que contenga el texto
    for (const label of document.querySelectorAll("label")) {
      if ((label.textContent ?? "").includes(text)) {
        const inp = label.querySelector("input");
        if (inp) return inp as HTMLInputElement;
      }
    }

    // 3. <span> con texto exacto → subir DOM
    for (const span of document.querySelectorAll("span")) {
      if (span.textContent?.trim() === text) {
        let p = span.parentElement;
        while (p && p !== document.body) {
          const inp = p.querySelector("input");
          if (inp) return inp as HTMLInputElement;
          p = p.parentElement;
        }
      }
    }
    return null;
  }

  // Espera que un elemento cambie un atributo a un valor dado
  function waitForAttr(el: Element, attr: string, value: string, timeout = 3000): Promise<boolean> {
    return new Promise((resolve) => {
      if (el.getAttribute(attr) === value) return resolve(true);
      const obs = new MutationObserver(() => {
        if (el.getAttribute(attr) === value) { obs.disconnect(); resolve(true); }
      });
      obs.observe(el, { attributes: true, attributeFilter: [attr] });
      setTimeout(() => { obs.disconnect(); resolve(false); }, timeout);
    });
  }

  // Encuentra el label[role="combobox"] que tiene un span con el texto exacto
  function findCombobox(labelText: string): HTMLElement | null {
    for (const cb of document.querySelectorAll<HTMLElement>('[role="combobox"]')) {
      for (const span of cb.querySelectorAll("span")) {
        if (span.textContent?.trim() === labelText) return cb;
      }
    }
    return null;
  }

  // Abre el combobox y espera a que esté expandido
  async function openDropdownNearText(labelText: string): Promise<HTMLElement | null> {
    const cb = findCombobox(labelText);
    if (!cb) return null;
    cb.click();
    await waitForAttr(cb, "aria-expanded", "true", 2000);
    return cb;
  }

  // Selecciona una opción buscando por texto en todo el DOM (sin depender de roles)
  async function pickOption(optionText: string): Promise<boolean> {
    await delay(300); // pequeña espera para que el portal se renderice

    // Buscar el elemento hoja (sin hijos) cuyo textContent sea exactamente optionText
    // Los portales de Facebook suelen ser spans o divs con texto directo
    function findLeafWithText(text: string): HTMLElement | null {
      const all = document.querySelectorAll<HTMLElement>("li, [role='option'], [role='menuitem'], [role='menuitemradio']");
      for (const el of all) {
        if (el.textContent?.trim() === text) return el;
      }
      // Fallback: cualquier elemento cuyo texto directo coincida
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
      let node: HTMLElement | null;
      while ((node = walker.nextNode() as HTMLElement | null)) {
        if (
          node.children.length === 0 &&
          node.textContent?.trim() === text &&
          node.offsetParent !== null
        ) return node;
      }
      return null;
    }

    // Esperar hasta 3s que aparezca el elemento con el texto
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const el = findLeafWithText(optionText);
      if (el) {
        // Subir al ancestro clickeable si el nodo es muy profundo
        let target: HTMLElement = el;
        let p = el.parentElement;
        while (p && p !== document.body) {
          if (p.getAttribute("role") === "option" || p.tagName === "LI") { target = p; break; }
          p = p.parentElement;
        }
        target.click();
        return true;
      }
      await delay(200);
    }
    return false;
  }

  // ─── 1. TÍTULO ───────────────────────────────────────────────────────────
  try {
    const el =
      inputNearText("Título") ??
      Array.from(document.querySelectorAll<HTMLInputElement>("input[type=text]")).find(
        (el) => el.offsetParent !== null && !el.readOnly && !el.disabled
      ) ??
      null;
    if (el) { fill(el, data.title); r.title = "ok"; }
    else r.title = "no encontrado";
  } catch (e) { r.title = String(e); }

  await delay(300);

  // ─── 2. PRECIO ───────────────────────────────────────────────────────────
  try {
    const el =
      inputNearText("Precio") ??
      document.querySelector<HTMLInputElement>("input[type=number]") ??
      document.querySelector<HTMLInputElement>("input[inputmode=decimal]") ??
      document.querySelector<HTMLInputElement>("input[inputmode=numeric]") ??
      // Segundo input de texto visible (después del título)
      (() => {
        const visible = Array.from(
          document.querySelectorAll<HTMLInputElement>("input[type=text], input:not([type])")
        ).filter((el) => el.offsetParent !== null && !el.readOnly && !el.disabled);
        return visible[1] ?? null;
      })();
    if (el) { fill(el, data.price); r.price = "ok"; }
    else r.price = "no encontrado";
  } catch (e) { r.price = String(e); }

  await delay(400);

  // ─── 3. CATEGORÍA → "Varios" ─────────────────────────────────────────────
  try {
    const trigger = await openDropdownNearText("Categoría");
    if (!trigger) { r.category = "trigger no encontrado"; }
    else {
      await delay(800);
      // Diagnóstico: listar todas las opciones visibles para depuración
      const allOpts = Array.from(document.querySelectorAll<HTMLElement>(
        '[role="option"], [role="menuitem"], [role="menuitemradio"], li'
      )).map((el) => el.textContent?.trim()).filter(Boolean).slice(0, 10);
      const ok = await pickOption("Varios");
      r.category = ok ? "ok" : `opción no encontrada (opciones vistas: ${allOpts.join(" | ") || "ninguna"})`;
    }
  } catch (e) { r.category = String(e); }

  await delay(500);

  // ─── 4. ESTADO → "Nuevo" ─────────────────────────────────────────────────
  try {
    const trigger = await openDropdownNearText("Estado");
    if (!trigger) { r.condition = "trigger no encontrado"; }
    else {
      await delay(800);
      const allOpts = Array.from(document.querySelectorAll<HTMLElement>(
        '[role="option"], [role="menuitem"], [role="menuitemradio"], li'
      )).map((el) => el.textContent?.trim()).filter(Boolean).slice(0, 10);
      const ok = await pickOption("Nuevo");
      r.condition = ok ? "ok" : `opción no encontrada (opciones vistas: ${allOpts.join(" | ") || "ninguna"})`;
    }
  } catch (e) { r.condition = String(e); }

  await delay(500);

  // ─── 5. DESCRIPCIÓN (auto-abre "Más detalles" si es necesario) ───────────
  try {
    let descEl = document.querySelector<HTMLTextAreaElement>("textarea[data-interactable]");

    if (!descEl || descEl.offsetParent === null) {
      // Buscar y hacer click en "Más detalles"
      const btns = document.querySelectorAll<HTMLElement>(
        'div[role="button"], button, [tabindex="0"]'
      );
      for (const btn of btns) {
        const t = btn.textContent?.trim() ?? "";
        if (t === "Más detalles" || t === "More details" || t.includes("Más detalles")) {
          btn.click();
          break;
        }
      }
      await delay(700);
      descEl = document.querySelector<HTMLTextAreaElement>("textarea[data-interactable]");
    }

    if (descEl) { fill(descEl, data.description); r.description = "ok"; }
    else r.description = "no encontrado (abre Más detalles manualmente)";
  } catch (e) { r.description = String(e); }

  await delay(400);

  // ─── 6. SKU (Número de referencia del vendedor) ───────────────────────────
  try {
    // El campo SKU en Facebook está en "Más detalles" — buscar por label
    let skuEl: HTMLInputElement | null = null;
    for (const label of document.querySelectorAll("label")) {
      const spans = label.querySelectorAll("span");
      for (const span of spans) {
        const t = span.textContent?.trim() ?? "";
        if (t === "SKU" || t === "Número de referencia del vendedor" || t === "Número de artículo del vendedor") {
          skuEl = label.querySelector<HTMLInputElement>("input") ?? null;
          break;
        }
      }
      if (skuEl) break;
    }
    skuEl = skuEl ?? inputNearText("SKU") ?? null;
    if (skuEl) { fill(skuEl, data.sku); r.sku = "ok"; }
    else r.sku = "campo no visible (abre Más detalles)";
  } catch (e) { r.sku = String(e); }

  await delay(300);

  // ─── 7. ETIQUETAS — se hace en paso separado vía CDP trusted click ───────────
  try {
    let tagEl: HTMLTextAreaElement | null = null;
    for (const label of document.querySelectorAll("label")) {
      for (const span of label.querySelectorAll("span")) {
        const t = span.textContent?.trim() ?? "";
        if (t === "Etiquetas de productos" || t === "Product tags") {
          tagEl = label.querySelector<HTMLTextAreaElement>("textarea") ?? null;
          break;
        }
      }
      if (tagEl) break;
    }
    if (tagEl) {
      const rect = tagEl.getBoundingClientRect();
      r.tags = "pendiente";
      (r as any).tagCoords = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    } else {
      r.tags = "campo no encontrado";
    }
  } catch (e) { r.tags = String(e); }

  await delay(400);

  // ─── 8. UBICACIÓN → "Mazatlán" ───────────────────────────────────────────
  try {
    const locInput =
      document.querySelector<HTMLInputElement>('input[role="combobox"][aria-label="Ubicación"]') ??
      document.querySelector<HTMLInputElement>('input[role="combobox"][aria-label="Location"]') ??
      document.querySelector<HTMLInputElement>("input[aria-label*='Ubicaci']");

    if (locInput) {
      // Limpiar y escribir "Mazatlán"
      locInput.focus();
      locInput.select();
      document.execCommand("insertText", false, "Mazatlán");

      // Esperar que aria-expanded pase a "true" (dropdown abierto)
      await new Promise<void>((resolve) => {
        if (locInput.getAttribute("aria-expanded") === "true") return resolve();
        const obs = new MutationObserver(() => {
          if (locInput.getAttribute("aria-expanded") === "true") { obs.disconnect(); resolve(); }
        });
        obs.observe(locInput, { attributes: true, attributeFilter: ["aria-expanded"] });
        setTimeout(() => { obs.disconnect(); resolve(); }, 4000);
      });

      // Dar tiempo al portal de React para renderizar las opciones
      await delay(600);

      // Navegar con teclado: ArrowDown enfoca la primera opción, Enter la confirma.
      // Esto funciona independientemente de dónde esté el portal en el DOM.
      locInput.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, bubbles: true }));
      await delay(200);
      locInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true }));
      await delay(200);
      locInput.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", keyCode: 13, bubbles: true }));

      // Verificar que la alerta desapareció (aria-invalid ya no es "true")
      await delay(400);
      const invalid = locInput.getAttribute("aria-invalid") === "true";
      r.location = invalid ? "seleccionada con teclado (verifica manualmente)" : "ok";
    } else {
      r.location = "campo no encontrado";
    }
  } catch (e) { r.location = String(e); }

  await delay(500);

  // ─── 9. PREFERENCIAS DE ENTREGA (todos los checks) ───────────────────────
  try {
    let checked = 0;

    // Checkboxes nativos — excluir el switch "Promocionar tras publicar"
    const checkboxes = document.querySelectorAll<HTMLInputElement>("input[type=checkbox]");
    for (const cb of checkboxes) {
      const label = cb.getAttribute("aria-label") ?? "";
      if (label.includes("Promocionar") || label.includes("Ocultar")) continue;
      if (!cb.checked) {
        cb.click();
        checked++;
        await delay(100);
      }
    }

    // div[role="checkbox"] (Facebook custom) — excluir "Promocionar" y "Ocultar"
    const divCbs = document.querySelectorAll<HTMLElement>('[role="checkbox"]');
    for (const cb of divCbs) {
      const label = cb.getAttribute("aria-label") ?? "";
      if (label.includes("Promocionar") || label.includes("Ocultar")) continue;
      if (cb.getAttribute("aria-checked") !== "true") {
        cb.click();
        checked++;
        await delay(100);
      }
    }

    r.delivery = checked > 0 ? `${checked} opciones marcadas` : "no encontrado";
  } catch (e) { r.delivery = String(e); }

  await delay(300);

  // ─── 10. DESMARCAR "Promocionar tras publicar" ────────────────────────────
  try {
    // Es un input[role="switch"] con aria-label="Promocionar tras publicar"
    const promo = document.querySelector<HTMLInputElement>(
      'input[role="switch"][aria-label*="Promocionar"]'
    );
    if (promo) {
      // Si está activado (aria-checked="true" o checked=true), desactivarlo
      const isOn = promo.getAttribute("aria-checked") === "true" || promo.checked;
      if (isOn) {
        promo.click();
        r.promo = "desactivado";
      } else {
        r.promo = "ya estaba desactivado";
      }
    } else {
      r.promo = "switch no encontrado";
    }
  } catch (e) { r.promo = String(e); }

  // ─── 11. DESMARCAR "Ocultar a amigos" ────────────────────────────────────
  try {
    const ocultar = document.querySelector<HTMLInputElement>(
      'input[role="switch"][aria-label*="Ocultar"]'
    );
    if (ocultar) {
      const isOn = ocultar.getAttribute("aria-checked") === "true" || ocultar.checked;
      if (isOn) { ocultar.click(); r.ocultar = "desactivado"; }
      else r.ocultar = "ya estaba desactivado";
    } else {
      r.ocultar = "switch no encontrado";
    }
  } catch (e) { r.ocultar = String(e); }

  return { ok: true, results: r };
}

// ─── Función autocontenida para insertar tags (requiere focus previo vía CDP) ──
// IMPORTANTE: no puede referenciar nada del scope externo.

async function injectInsertTags(
  tags: string[]
): Promise<{ ok: boolean; count: number }> {
  function delay(ms: number) {
    return new Promise<void>((res) => setTimeout(res, ms));
  }

  function chipCount() {
    return document.querySelectorAll('[role="listitem"] [aria-label^="Eliminar"]').length;
  }

  function findSubmitButton(): HTMLElement | null {
    return (
      document.querySelector<HTMLElement>('[aria-label="Haz clic para enviar el valor actual"]') ??
      document.querySelector<HTMLElement>('[aria-label="Click to submit current value"]') ??
      null
    );
  }

  // Buscar el textarea de etiquetas (ya debería tener el focus por CDP click)
  let tagEl: HTMLTextAreaElement | null = null;
  for (const label of document.querySelectorAll("label")) {
    for (const span of label.querySelectorAll("span")) {
      const t = span.textContent?.trim() ?? "";
      if (t === "Etiquetas de productos" || t === "Product tags") {
        tagEl = label.querySelector<HTMLTextAreaElement>("textarea") ?? null;
        break;
      }
    }
    if (tagEl) break;
  }

  if (!tagEl) return { ok: false, count: 0 };

  let inserted = 0;

  for (const tag of tags) {
    const before = chipCount();

    // 1. Escribir el tag (el campo ya tiene focus por CDP click previo)
    document.execCommand("insertText", false, tag);
    await delay(300);

    // 2. Click en el botón "enviar valor actual" para crear el chip
    const submitBtn = findSubmitButton();
    if (submitBtn) {
      submitBtn.click();
    } else {
      // Fallback: keyup Enter si no aparece el botón
      tagEl.dispatchEvent(
        new KeyboardEvent("keyup", { key: "Enter", keyCode: 13, bubbles: true })
      );
    }

    // 3. Esperar que el chip aparezca (máx 1.5s)
    const deadline = Date.now() + 1500;
    while (Date.now() < deadline && chipCount() <= before) {
      await delay(100);
    }

    if (chipCount() > before) inserted++;
    await delay(200);
  }

  return { ok: true, count: inserted };
}

// ─── Función para campos individuales (Título, Descripción, Precio) ─────────

function injectFillField(
  field: string,
  value: string
): { ok: boolean; error?: string } {
  function setReactValue(el: HTMLInputElement | HTMLTextAreaElement, val: string) {
    el.focus();
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(0, el.value.length);
    else el.select();
    if (!document.execCommand("insertText", false, val)) {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
    }
  }

  function findEl(f: string): Element | null {
    if (f === "title") {
      return (
        Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
          (el) => (el.getAttribute("aria-label") ?? "").toLowerCase().includes("título")
        ) ??
        Array.from(document.querySelectorAll<HTMLInputElement>("input[type=text]")).find(
          (el) => el.offsetParent !== null && !el.readOnly && !el.disabled
        ) ??
        null
      );
    }
    if (f === "price") {
      return (
        Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
          (el) => (el.getAttribute("aria-label") ?? "").toLowerCase().includes("precio")
        ) ??
        document.querySelector("input[type=number]") ??
        document.querySelector("input[inputmode=decimal]") ??
        (() => {
          const visible = Array.from(
            document.querySelectorAll<HTMLInputElement>("input[type=text], input:not([type])")
          ).filter((el) => el.offsetParent !== null && !el.readOnly && !el.disabled);
          return visible[1] ?? null;
        })()
      );
    }
    if (f === "description") {
      return (
        document.querySelector("textarea[data-interactable]") ??
        document.querySelector('textarea[aria-label*="escripci" i]') ??
        Array.from(document.querySelectorAll("label")).find((l) =>
          l.textContent?.includes("Descripción")
        )?.querySelector("textarea") ??
        document.querySelector("textarea") ??
        null
      );
    }
    return null;
  }

  const el = findEl(field);
  if (!el) return { ok: false, error: `Campo "${field}" no encontrado en el formulario.` };

  try {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      setReactValue(el, value);
    } else {
      const ce = el as HTMLElement;
      ce.focus();
      document.execCommand("selectAll", false);
      document.execCommand("insertText", false, value);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error al insertar" };
  }
}

// ─── Componente ─────────────────────────────────────────────────────────────

interface Props {
  product: Product | null;
  drafts: Draft[];
  groups: Group[];
  onResultSaved: (result: PublishResult) => void;
}

type FieldKey = "title" | "price" | "description";

const FIELD_LABELS: Record<string, string> = {
  title: "Título",
  price: "Precio",
  category: "Categoría",
  condition: "Estado",
  description: "Descripción",
  sku: "SKU",
  tags: "Etiquetas",
  location: "Ubicación",
  delivery: "Entrega",
  promo: "Promocionar",
  ocultar: "Ocultar amigos",
};

export function TabPrepare({ product, drafts, groups, onResultSaved }: Props) {
  const [selectedDraft, setSelectedDraft] = useState<Draft | null>(null);
  const [destination, setDestination] = useState<"marketplace" | "group">("marketplace");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [fbUrl, setFbUrl] = useState("");
  const [copiedField, setCopiedField] = useState<FieldKey | null>(null);
  const [insertedField, setInsertedField] = useState<FieldKey | null>(null);
  const [insertError, setInsertError] = useState<string | null>(null);
  const [insertAllResults, setInsertAllResults] = useState<Record<string, string> | null>(null);
  const [insertingAll, setInsertingAll] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmSuccess, setConfirmSuccess] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [injectingPhotos, setInjectingPhotos] = useState(false);
  const [injectPhotoResult, setInjectPhotoResult] = useState<string | null>(null);

  if (!product) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2 p-6">
        <svg className="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
        </svg>
        <p className="text-sm text-center">Selecciona un producto en la pestaña Catálogo para preparar su publicación.</p>
      </div>
    );
  }

  const cover = product.images.find((i) => i.isCover) ?? product.images[0];
  const displayPrice = product.salePrice ?? product.price;
  const draftTitle = selectedDraft?.title ?? product.title;
  const draftDescription = selectedDraft?.description ?? product.description;
  const tags = generateTags(product, selectedDraft);
  const fbSku = generateFbSku(product);

  async function getMarketplaceTab(): Promise<number | null> {
    const tabs = await chrome.tabs.query({
      url: "https://www.facebook.com/marketplace/create/item*",
    });
    return tabs[0]?.id ?? null;
  }

  async function copyText(text: string, field: FieldKey) {
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1500);
  }

  async function insertField(field: FieldKey, value: string) {
    setInsertError(null);
    const tabId = await getMarketplaceTab();
    if (!tabId) {
      setInsertError('Abre "Crear artículo" en Facebook Marketplace primero.');
      return;
    }
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: injectFillField,
        args: [field, value],
      });
      const result = results[0]?.result as { ok: boolean; error?: string } | undefined;
      if (result?.ok) {
        setInsertedField(field);
        setTimeout(() => setInsertedField(null), 1500);
      } else {
        setInsertError(result?.error ?? "No se pudo insertar el campo.");
      }
    } catch (err) {
      setInsertError(err instanceof Error ? err.message : "Error al insertar");
    }
  }

  async function insertAll() {
    setInsertError(null);
    setInsertAllResults(null);
    const tabId = await getMarketplaceTab();
    if (!tabId) {
      setInsertError('Abre "Crear artículo" en Facebook Marketplace primero.');
      return;
    }
    setInsertingAll(true);
    try {
      // Paso 1: llenar todos los campos excepto etiquetas
      const execResults = await chrome.scripting.executeScript({
        target: { tabId },
        func: injectFillAll,
        args: [{ title: draftTitle, price: String(displayPrice), description: draftDescription, sku: fbSku }],
      });
      const result = execResults[0]?.result as
        | { ok: boolean; results: Record<string, string> & { tagCoords?: { x: number; y: number } } }
        | undefined;

      const displayResults: Record<string, string> = { ...(result?.results ?? {}) };
      delete (displayResults as any).tagCoords;

      // Paso 2: si hay coordenadas del textarea de etiquetas, hacer CDP click y luego insertar tags
      const tagCoords = (result?.results as any)?.tagCoords as { x: number; y: number } | undefined;
      if (tagCoords && tags.length > 0) {
        // Enviar mensaje al background para que haga el click CDP (isTrusted: true)
        chrome.runtime.sendMessage({
          type: "MM_TRUSTED_CLICK",
          tabId,
          x: tagCoords.x,
          y: tagCoords.y,
        });

        // Esperar a que el click CDP active el campo
        await new Promise<void>((res) => setTimeout(res, 600));

        // Paso 3: insertar tags con el campo ya activo
        const tagExecResults = await chrome.scripting.executeScript({
          target: { tabId },
          func: injectInsertTags,
          args: [tags],
        });
        const tagResult = tagExecResults[0]?.result as { ok: boolean; count: number } | undefined;

        if (tagResult?.ok) {
          displayResults.tags = `${tagResult.count} etiquetas insertadas`;
        } else {
          displayResults.tags = "error al insertar etiquetas";
        }
      }

      if (Object.keys(displayResults).length > 0) {
        setInsertAllResults(displayResults);
      }
    } catch (err) {
      setInsertError(err instanceof Error ? err.message : "Error al insertar todo");
    } finally {
      setInsertingAll(false);
    }
  }

  // ─── Validación de URL de Facebook ──────────────────────────────────────────
  function isValidFbUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname;
      if (host !== "www.facebook.com" && host !== "facebook.com") return false;
      return (
        parsed.pathname.includes("/marketplace/item/") ||
        parsed.pathname.includes("/groups/")
      );
    } catch {
      return false;
    }
  }

  // ─── Descarga de fotografías ─────────────────────────────────────────────────
  async function downloadImage(url: string, filename: string) {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      console.error("Error descargando imagen:", err);
    }
  }

  async function injectPhotosToFacebook() {
    const tabId = await getMarketplaceTab();
    if (!tabId) {
      setInsertError('Abre "Crear artículo" en Facebook Marketplace primero.');
      return;
    }
    setInjectingPhotos(true);
    setInjectPhotoResult(null);
    try {
      // 1. Descargar bytes desde el sidepanel (tiene host_permissions, sin CORS)
      const sorted = [...product.images].sort((a, b) => a.order - b.order);
      const imageData: { buffer: ArrayBuffer; type: string; filename: string }[] = [];

      for (const img of sorted) {
        const url = `http://localhost:3000${img.url}`;
        const res = await fetch(url);
        if (!res.ok) continue;
        const buffer = await res.arrayBuffer();
        const type = res.headers.get("content-type") ?? "image/jpeg";
        const filename = decodeURIComponent(url.split("/").pop() ?? "foto.jpg");
        imageData.push({ buffer, type, filename });
      }

      if (imageData.length === 0) {
        setInjectPhotoResult("✗ No se pudieron cargar las imágenes desde el servidor");
        return;
      }

      // 2. Convertir ArrayBuffers a base64 (executeScript args deben ser JSON-serializable)
      const imageDataB64 = imageData.map(({ buffer, type, filename }) => {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        return { b64: btoa(binary), type, filename };
      });

      // 3. Ejecutar en world: "MAIN" — mismo contexto JS de Facebook, sin barrera de mundos
      const execResults = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: (data: { b64: string; type: string; filename: string }[]) => {
          const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
          if (!fileInput) {
            return {
              ok: false,
              count: 0,
              error: 'No se encontró el campo de subida. Haz clic en "Subir a FB" antes de tocar el área de fotos de Facebook.',
            };
          }

          const dt = new DataTransfer();
          for (const { b64, type, filename } of data) {
            const binary = atob(b64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type });
            dt.items.add(new File([blob], filename, { type }));
          }

          fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event("change", { bubbles: true }));
          fileInput.dispatchEvent(new Event("input", { bubbles: true }));

          return { ok: true, count: dt.files.length };
        },
        args: [imageDataB64],
      });

      const result = execResults[0]?.result as
        | { ok: boolean; count: number; error?: string }
        | undefined;

      if (result?.ok) {
        setInjectPhotoResult(`✓ ${result.count} foto${result.count !== 1 ? "s" : ""} enviada${result.count !== 1 ? "s" : ""} al formulario`);
      } else {
        setInjectPhotoResult(`✗ ${result?.error ?? "No se pudo subir"}`);
      }
    } catch (err) {
      setInjectPhotoResult(`✗ ${err instanceof Error ? err.message : "Error"}`);
    } finally {
      setInjectingPhotos(false);
      setTimeout(() => setInjectPhotoResult(null), 6000);
    }
  }

  async function downloadAll() {
    if (!product) return;
    setDownloadingAll(true);
    const sorted = [...product.images].sort((a, b) => a.order - b.order);
    for (let i = 0; i < sorted.length; i++) {
      const img = sorted[i];
      const ext = img.url.match(/\.[a-zA-Z]+$/)?.[0] ?? ".jpg";
      await downloadImage(`http://localhost:3000${img.url}`, `foto-${i + 1}${ext}`);
      if (i < sorted.length - 1) await new Promise<void>((r) => setTimeout(r, 400));
    }
    setDownloadingAll(false);
  }

  function openMarketplace() {
    chrome.tabs.create({ url: "https://www.facebook.com/marketplace/create/item" });
  }

  function openGroup(url: string) {
    chrome.tabs.create({ url });
  }

  async function handleConfirm() {
    const trimmedUrl = fbUrl.trim();
    if (!trimmedUrl) {
      setConfirmError("Ingresa la URL del anuncio publicado en Facebook.");
      return;
    }
    if (!isValidFbUrl(trimmedUrl)) {
      setConfirmError(
        "La URL debe ser de Facebook Marketplace (facebook.com/marketplace/item/...) o de un Grupo (facebook.com/groups/...)."
      );
      return;
    }

    // Verificar duplicado en chrome.storage
    const existing = await new Promise<PublishResult[]>((resolve) => {
      chrome.storage.local.get("publishResults", (data) => {
        resolve((data["publishResults"] as PublishResult[]) ?? []);
      });
    });
    if (existing.some((r) => r.productId === product.id && r.fbUrl === trimmedUrl)) {
      setConfirmError("Esta URL ya fue registrada para este producto.");
      return;
    }

    setConfirming(true);
    setConfirmError(null);
    try {
      const group = groups.find((g) => g.id === selectedGroupId);
      await confirmListing({
        productId: product.id,
        draftId: selectedDraft?.id,
        fbUrl: trimmedUrl,
        groupId: destination === "group" ? selectedGroupId : undefined,
      });

      const result: PublishResult = {
        productId: product.id,
        productTitle: product.title,
        draftTitle: selectedDraft?.title ?? product.title,
        destination,
        groupId: destination === "group" ? selectedGroupId : undefined,
        groupName: destination === "group" ? group?.name : undefined,
        timestamp: new Date().toISOString(),
        status: "confirmed",
        fbUrl: trimmedUrl,
      };

      chrome.storage.local.get("publishResults", (data) => {
        const existing = (data["publishResults"] as PublishResult[] | undefined) ?? [];
        const updated = [result, ...existing].slice(0, 100);
        chrome.storage.local.set({ publishResults: updated });
      });

      onResultSaved(result);
      setConfirmSuccess(true);
      setFbUrl("");
      setTimeout(() => setConfirmSuccess(false), 3000);
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : "Error al confirmar");
    } finally {
      setConfirming(false);
    }
  }

  function FieldActions({ field, value }: { field: FieldKey; value: string }) {
    return (
      <div className="flex items-center gap-2">
        <button
          onClick={() => copyText(value, field).catch(console.error)}
          className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
        >
          {copiedField === field ? (
            <><IconCheck className="w-3 h-3 text-green-500" /> Copiado</>
          ) : (
            <><IconCopy className="w-3 h-3" /> Copiar</>
          )}
        </button>
        <span className="text-gray-300">|</span>
        <button
          onClick={() => insertField(field, value).catch(console.error)}
          className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800"
        >
          {insertedField === field ? (
            <><IconCheck className="w-3 h-3 text-green-500" /> Insertado</>
          ) : (
            <><IconInsert className="w-3 h-3" /> Insertar</>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* Producto seleccionado */}
      <div className="flex items-center gap-3 p-3 border-b border-gray-200 bg-gray-50">
        {cover ? (
          <img src={`http://localhost:3000${cover.url}`} alt={product.title} className="w-10 h-10 object-cover rounded" />
        ) : (
          <div className="w-10 h-10 bg-gray-200 rounded" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">{product.title}</p>
          <p className="text-xs text-gray-500">{product.sku} · ${displayPrice}</p>
        </div>
      </div>

      <div className="p-3 space-y-4">
        {/* Fotografías */}
        {product.images.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                Fotografías ({product.images.length})
              </label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => injectPhotosToFacebook().catch(console.error)}
                  disabled={injectingPhotos}
                  className="text-xs text-green-700 hover:text-green-900 font-medium disabled:text-gray-400"
                  title="Envía las fotos directamente al formulario de Facebook"
                >
                  {injectingPhotos ? "Enviando..." : "Subir a FB"}
                </button>
                <button
                  onClick={() => downloadAll().catch(console.error)}
                  disabled={downloadingAll}
                  className="text-xs text-blue-600 hover:text-blue-800 disabled:text-gray-400"
                >
                  {downloadingAll ? "..." : "Descargar"}
                </button>
              </div>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[...product.images]
                .sort((a, b) => a.order - b.order)
                .map((img, idx) => (
                  <div key={img.url} className="relative flex-shrink-0 group">
                    <img
                      src={`http://localhost:3000${img.url}`}
                      alt={`Foto ${idx + 1}`}
                      className={`w-20 h-20 object-cover rounded border-2 ${
                        img.isCover ? "border-blue-400" : "border-gray-200"
                      }`}
                    />
                    <button
                      onClick={() => {
                        const ext = img.url.match(/\.[a-zA-Z]+$/)?.[0] ?? ".jpg";
                        downloadImage(`http://localhost:3000${img.url}`, `foto-${idx + 1}${ext}`).catch(console.error);
                      }}
                      className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded"
                      title="Descargar foto"
                    >
                      <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                    </button>
                    {img.isCover && (
                      <span className="absolute top-0.5 left-0.5 text-[9px] bg-blue-500 text-white px-1 rounded leading-tight">
                        Portada
                      </span>
                    )}
                    <span className="absolute bottom-0.5 right-0.5 text-[9px] bg-black/50 text-white px-1 rounded leading-tight">
                      {idx + 1}
                    </span>
                  </div>
                ))}
            </div>
            {injectPhotoResult && (
              <p className={`text-xs mt-1 ${injectPhotoResult.startsWith("✓") ? "text-green-600" : "text-red-500"}`}>
                {injectPhotoResult}
              </p>
            )}
            {!injectPhotoResult && (
              <p className="text-xs text-gray-400 mt-1">
                Haz clic en <strong>"Subir a FB"</strong> <em>antes</em> de tocar el área de fotos en Facebook
              </p>
            )}
          </div>
        )}

        {/* Error */}
        {insertError && (
          <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md p-2 flex items-start justify-between gap-2">
            <span>{insertError}</span>
            <button onClick={() => setInsertError(null)} className="text-red-400 hover:text-red-600 font-bold shrink-0">✕</button>
          </div>
        )}

        {/* Borrador */}
        {drafts.length > 0 && (
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Borrador</label>
            <select
              className="mt-1 w-full text-sm border border-gray-300 rounded-md py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={selectedDraft?.id ?? ""}
              onChange={(e) => {
                const d = drafts.find((d) => d.id === e.target.value) ?? null;
                setSelectedDraft(d);
              }}
            >
              <option value="">— Usar datos del producto —</option>
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
          </div>
        )}

        {/* Título */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Título</label>
            <FieldActions field="title" value={draftTitle} />
          </div>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 text-gray-800">{draftTitle}</div>
        </div>

        {/* Descripción */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Descripción</label>
            <FieldActions field="description" value={draftDescription} />
          </div>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 text-gray-800 max-h-24 overflow-y-auto whitespace-pre-wrap">
            {draftDescription}
          </div>
        </div>

        {/* Precio */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Precio</label>
            <FieldActions field="price" value={String(displayPrice)} />
          </div>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 font-semibold text-blue-700">${displayPrice}</div>
        </div>

        {/* SKU Facebook */}
        <div>
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">SKU Facebook</label>
          <div className="text-sm bg-white border border-gray-200 rounded-md p-2 font-mono text-gray-700 mt-1">{fbSku}</div>
        </div>

        {/* Etiquetas preview */}
        <div>
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Etiquetas generadas</label>
          <div className="mt-1 flex flex-wrap gap-1">
            {tags.map((tag) => (
              <span key={tag} className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full border border-gray-200">
                {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Insertar todo */}
        <button
          onClick={() => insertAll().catch(console.error)}
          disabled={insertingAll}
          className="w-full flex items-center justify-center gap-2 text-sm bg-purple-600 hover:bg-purple-700 disabled:bg-purple-300 text-white py-2 rounded-md transition-colors"
        >
          <IconInsert className="w-4 h-4" />
          {insertingAll ? "Insertando..." : "Insertar todo en Facebook"}
        </button>

        {/* Resultados del insertar todo */}
        {insertAllResults && (
          <div className="bg-gray-50 border border-gray-200 rounded-md p-2 space-y-1">
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-1">Resultados</p>
            {Object.entries(insertAllResults).map(([key, value]) => (
              <div key={key} className="flex items-center gap-2 text-xs">
                <span className={value === "ok" || value.includes("ok") || value.includes("marcadas") || value.includes("etiquetas") ? "text-green-600" : "text-red-500"}>
                  {value === "ok" || value.includes("ok") || value.includes("marcadas") || value.includes("etiquetas") ? "✓" : "✗"}
                </span>
                <span className="text-gray-600 font-medium w-20 shrink-0">{FIELD_LABELS[key] ?? key}</span>
                <span className={`${value === "ok" ? "text-green-600" : "text-gray-500"} truncate`}>
                  {value === "ok" ? "insertado" : value}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Destino */}
        <div>
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Destino</label>
          <div className="mt-1 flex gap-2">
            <button
              onClick={() => setDestination("marketplace")}
              className={`flex-1 text-sm py-1.5 rounded-md border transition-colors ${
                destination === "marketplace"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              Marketplace
            </button>
            <button
              onClick={() => setDestination("group")}
              className={`flex-1 text-sm py-1.5 rounded-md border transition-colors ${
                destination === "group"
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
              }`}
            >
              Grupo
            </button>
          </div>
        </div>

        {/* Selector de grupo */}
        {destination === "group" && groups.length > 0 && (
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Grupo</label>
            <select
              className="mt-1 w-full text-sm border border-gray-300 rounded-md py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
            >
              <option value="">— Seleccionar grupo —</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name} ({g.city})</option>
              ))}
            </select>
            {selectedGroupId && (
              <button
                onClick={() => {
                  const g = groups.find((g) => g.id === selectedGroupId);
                  if (g) openGroup(g.fbUrl);
                }}
                className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
              >
                <IconExternalLink className="w-3 h-3" /> Abrir grupo en Facebook
              </button>
            )}
          </div>
        )}

        {/* Botón abrir Facebook */}
        {destination === "marketplace" && (
          <button
            onClick={openMarketplace}
            className="w-full flex items-center justify-center gap-2 text-sm bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-md transition-colors"
          >
            <IconExternalLink className="w-4 h-4" />
            Abrir Facebook Marketplace
          </button>
        )}

        {/* Confirmar publicación */}
        <div className="border-t border-gray-200 pt-3">
          <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Confirmar publicación</label>
          <p className="text-xs text-gray-400 mt-0.5">Pega aquí la URL del anuncio que creaste en Facebook.</p>
          <input
            type="url"
            placeholder="https://www.facebook.com/marketplace/item/..."
            value={fbUrl}
            onChange={(e) => setFbUrl(e.target.value)}
            className="mt-2 w-full text-sm border border-gray-300 rounded-md py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {confirmError && <p className="text-xs text-red-600 mt-1">{confirmError}</p>}
          {confirmSuccess && (
            <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
              <IconCheck className="w-3 h-3" /> Publicación confirmada y guardada
            </p>
          )}
          <button
            onClick={() => handleConfirm().catch(console.error)}
            disabled={confirming}
            className="mt-2 w-full text-sm bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white py-2 rounded-md transition-colors"
          >
            {confirming ? "Guardando..." : "Confirmar publicado"}
          </button>
        </div>
      </div>
    </div>
  );
}
