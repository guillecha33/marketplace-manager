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

// ─── Panel flotante de fotografías ───────────────────────────────────────────

type ShowPhotosMessage = {
  type: "MM_SHOW_PHOTOS";
  images: { url: string; order: number; isCover: boolean }[];
  productTitle: string;
};

// Cache de Blobs pre-cargados: fullUrl → Blob
const blobCache = new Map<string, Blob>();

async function prefetchImages(urls: string[]): Promise<void> {
  await Promise.all(
    urls.map(async (url) => {
      if (blobCache.has(url)) return;
      try {
        const res = await fetch(url);
        if (res.ok) blobCache.set(url, await res.blob());
      } catch { /* ignorar */ }
    })
  );
}

function createPhotoPanel(
  images: ShowPhotosMessage["images"],
  productTitle: string
): HTMLElement {
  // Eliminar panel anterior si existe
  document.getElementById("mm-photo-panel")?.remove();

  const panel = document.createElement("div");
  panel.id = "mm-photo-panel";
  Object.assign(panel.style, {
    position: "fixed",
    top: "80px",
    right: "20px",
    width: "224px",
    background: "white",
    border: "1px solid #ccc",
    borderRadius: "10px",
    boxShadow: "0 6px 24px rgba(0,0,0,.18)",
    zIndex: "2147483647",
    fontFamily: "system-ui, -apple-system, sans-serif",
    userSelect: "none",
    overflow: "hidden",
  });

  // ── Header (arrastrable) ──────────────────────────────────────────────────
  const header = document.createElement("div");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 12px",
    background: "#1877f2",
    cursor: "move",
  });

  const hTitle = document.createElement("span");
  hTitle.textContent = "📷 Fotos — arrastra al formulario";
  Object.assign(hTitle.style, { color: "white", fontSize: "11px", fontWeight: "600" });

  const closeBtn = document.createElement("button");
  closeBtn.textContent = "✕";
  Object.assign(closeBtn.style, {
    background: "none", border: "none", color: "white",
    cursor: "pointer", fontSize: "14px", padding: "0", lineHeight: "1",
  });
  closeBtn.addEventListener("click", () => panel.remove());

  header.appendChild(hTitle);
  header.appendChild(closeBtn);
  panel.appendChild(header);

  // ── Nombre del producto ───────────────────────────────────────────────────
  const nameEl = document.createElement("div");
  nameEl.textContent = productTitle;
  Object.assign(nameEl.style, {
    fontSize: "11px", color: "#555", padding: "5px 12px",
    borderBottom: "1px solid #eee", whiteSpace: "nowrap",
    overflow: "hidden", textOverflow: "ellipsis",
  });
  panel.appendChild(nameEl);

  // ── Grid de imágenes ──────────────────────────────────────────────────────
  const grid = document.createElement("div");
  Object.assign(grid.style, {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "6px",
    padding: "8px",
    maxHeight: "340px",
    overflowY: "auto",
  });

  const sorted = [...images].sort((a, b) => a.order - b.order);

  for (let idx = 0; idx < sorted.length; idx++) {
    const imgData = sorted[idx];
    const fullUrl = imgData.url.startsWith("/") ? `http://localhost:3000${imgData.url}` : imgData.url;

    const wrapper = document.createElement("div");
    Object.assign(wrapper.style, { position: "relative" });

    const imgEl = document.createElement("img");
    imgEl.src = fullUrl;
    imgEl.draggable = true;
    imgEl.title = `Foto ${idx + 1}${imgData.isCover ? " — Portada" : ""} · arrastra aquí`;
    Object.assign(imgEl.style, {
      width: "100%",
      aspectRatio: "1",
      objectFit: "cover",
      borderRadius: "5px",
      border: `2px solid ${imgData.isCover ? "#1877f2" : "#ddd"}`,
      cursor: "grab",
      display: "block",
    });

    // dragstart: inyectar File en DataTransfer desde el cache de Blobs
    imgEl.addEventListener("dragstart", (e) => {
      if (!e.dataTransfer) return;
      const blob = blobCache.get(fullUrl);
      if (blob) {
        const filename = decodeURIComponent(fullUrl.split("/").pop() ?? `foto-${idx + 1}.png`);
        const file = new File([blob], filename, { type: blob.type });
        e.dataTransfer.items.add(file);
        e.dataTransfer.effectAllowed = "copy";
      }
    });

    // Badge con número de orden
    const badge = document.createElement("span");
    badge.textContent = String(idx + 1);
    Object.assign(badge.style, {
      position: "absolute", bottom: "3px", right: "3px",
      background: "rgba(0,0,0,.55)", color: "white",
      fontSize: "10px", width: "16px", height: "16px",
      borderRadius: "50%", display: "flex",
      alignItems: "center", justifyContent: "center",
      pointerEvents: "none",
    });

    wrapper.appendChild(imgEl);
    wrapper.appendChild(badge);
    grid.appendChild(wrapper);
  }

  panel.appendChild(grid);

  // ── Hacer el panel arrastrable (mover con el header) ─────────────────────
  let dragging = false, ox = 0, oy = 0, px = 0, py = 0;

  header.addEventListener("mousedown", (e) => {
    dragging = true;
    ox = e.clientX; oy = e.clientY;
    const r = panel.getBoundingClientRect();
    px = r.left; py = r.top;
    e.preventDefault();
  });
  document.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    panel.style.left = `${px + e.clientX - ox}px`;
    panel.style.top  = `${py + e.clientY - oy}px`;
    panel.style.right = "auto";
  });
  document.addEventListener("mouseup", () => { dragging = false; });

  return panel;
}

chrome.runtime.onMessage.addListener(
  (message: ShowPhotosMessage, _sender, sendResponse) => {
    if (message.type !== "MM_SHOW_PHOTOS") return false;

    const { images, productTitle } = message;
    const panel = createPhotoPanel(images, productTitle);
    document.body.appendChild(panel);

    // Pre-cargar blobs en segundo plano
    const urls = images.map((img) => img.url.startsWith("/") ? `http://localhost:3000${img.url}` : img.url);
    prefetchImages(urls).catch(console.error);

    sendResponse({ ok: true });
    return true;
  }
);

// ─── Inyección directa de fotos al input de Facebook ─────────────────────────

// ─── Inyección directa de fotos al input de Facebook ─────────────────────────
// Los bytes vienen ya descargados desde el sidepanel (que tiene host_permissions
// para localhost:3000 sin restricciones CORS). El content script solo crea los
// File objects y los asigna al <input type="file"> de Facebook.

type InjectPhotosMessage = {
  type: "MM_INJECT_PHOTOS";
  imageData: { buffer: ArrayBuffer; type: string; filename: string }[];
};

type InjectPhotosResponse = {
  ok: boolean;
  count: number;
  error?: string;
};

function injectPhotosToInput(
  imageData: InjectPhotosMessage["imageData"]
): InjectPhotosResponse {
  // Facebook puede tener varios file inputs (distintos momentos del flujo).
  // Tomamos el primero que encontremos, visible o no.
  const fileInputs = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
  const fileInput = fileInputs[0] ?? null;

  if (!fileInput) {
    return {
      ok: false,
      count: 0,
      error:
        'No se encontró el campo de subida. ' +
        'Asegúrate de estar en la página de crear artículo de Marketplace. ' +
        'NO abras el diálogo de fotos de Facebook — haz clic en "Subir a FB" ' +
        'antes de tocar cualquier botón de fotos en Facebook.',
    };
  }

  const dt = new DataTransfer();
  for (const { buffer, type, filename } of imageData) {
    const blob = new Blob([buffer], { type });
    dt.items.add(new File([blob], filename, { type }));
  }

  fileInput.files = dt.files;
  fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  fileInput.dispatchEvent(new Event("input", { bubbles: true }));

  return { ok: true, count: dt.files.length };
}

chrome.runtime.onMessage.addListener(
  (message: InjectPhotosMessage, _sender, sendResponse) => {
    if (message.type !== "MM_INJECT_PHOTOS") return false;
    try {
      sendResponse(injectPhotosToInput(message.imageData));
    } catch (err) {
      sendResponse({ ok: false, count: 0, error: String(err) });
    }
    return true;
  }
);

// ─── Llenado de campos del formulario ────────────────────────────────────────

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
