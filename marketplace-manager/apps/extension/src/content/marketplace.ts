/**
 * Content script inyectado en facebook.com/marketplace/create/item
 * Escucha mensajes del Side Panel y llena los campos del formulario.
 * No automatiza la publicación — solo autorrellena, el usuario sigue
 * teniendo control total (revisar y hacer clic en Publicar).
 */

type FillMessage = {
  type: "MM_FILL_FIELD";
  field: "title" | "price" | "description";
  value: string;
};

type FillResponse = {
  ok: boolean;
  error?: string;
};

/** Llena un input/textarea controlado por React usando el setter nativo */
function setReactInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;

  const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (nativeSetter) {
    nativeSetter.call(el, value);
  } else {
    el.value = value;
  }

  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Llena un div contenteditable */
function setContentEditable(el: HTMLElement, value: string) {
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  document.execCommand("insertText", false, value);
}

/** Encuentra el campo del formulario de Marketplace */
function findField(
  field: "title" | "price" | "description"
): HTMLInputElement | HTMLTextAreaElement | HTMLElement | null {
  if (field === "title") {
    return (
      document.querySelector<HTMLInputElement>('input[aria-label="Título"]') ??
      document.querySelector<HTMLInputElement>('input[aria-label="Title"]') ??
      // Buscar por placeholder
      document.querySelector<HTMLInputElement>('input[placeholder="Título"]') ??
      // Primer input de texto visible en el formulario
      document.querySelector<HTMLInputElement>(
        'form input[type="text"]:not([aria-hidden="true"])'
      ) ??
      // Fallback: cualquier input de texto visible
      Array.from(document.querySelectorAll<HTMLInputElement>("input[type=text]")).find(
        (el) =>
          el.offsetParent !== null &&
          !el.readOnly &&
          !el.disabled
      ) ??
      null
    );
  }

  if (field === "price") {
    return (
      document.querySelector<HTMLInputElement>('input[aria-label="Precio"]') ??
      document.querySelector<HTMLInputElement>('input[aria-label="Price"]') ??
      document.querySelector<HTMLInputElement>('input[placeholder="Precio"]') ??
      document.querySelector<HTMLInputElement>('input[type="number"]') ??
      // Buscar input con atributo que contenga "precio" (case-insensitive)
      Array.from(document.querySelectorAll<HTMLInputElement>("input")).find(
        (el) =>
          (el.getAttribute("aria-label") ?? "").toLowerCase().includes("precio")
      ) ??
      null
    );
  }

  if (field === "description") {
    // Intentar textarea primero
    const textarea =
      document.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Descripción"]'
      ) ??
      document.querySelector<HTMLTextAreaElement>(
        'textarea[aria-label="Description"]'
      ) ??
      document.querySelector<HTMLTextAreaElement>(
        'textarea[placeholder*="escripci"]'
      ) ??
      document.querySelector<HTMLTextAreaElement>("textarea");

    if (textarea) return textarea;

    // Fallback: div contenteditable con aria-label de descripción
    return (
      document.querySelector<HTMLElement>(
        'div[contenteditable="true"][aria-label*="escripci"]'
      ) ??
      document.querySelector<HTMLElement>(
        'div[contenteditable="true"][aria-label*="escription"]'
      ) ??
      null
    );
  }

  return null;
}

chrome.runtime.onMessage.addListener(
  (message: FillMessage, _sender, sendResponse: (r: FillResponse) => void) => {
    if (message.type !== "MM_FILL_FIELD") return false;

    const el = findField(message.field);

    if (!el) {
      sendResponse({
        ok: false,
        error: `Campo "${message.field}" no encontrado en el formulario. Asegúrate de estar en la página de crear artículo.`,
      });
      return true;
    }

    try {
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement
      ) {
        el.focus();
        setReactInputValue(el, message.value);
      } else {
        // contenteditable
        setContentEditable(el, message.value);
      }
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Error al insertar",
      });
    }

    return true; // indica respuesta asíncrona
  }
);
