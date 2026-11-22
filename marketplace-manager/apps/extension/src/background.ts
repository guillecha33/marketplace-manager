// Abre el Side Panel cuando el usuario hace clic en el icono
chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  }
});

// Configurar Side Panel para todas las páginas
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(console.error);

// ─── AUDITORÍA DE PERMISOS ───────────────────────────────────────────────────
// Permisos usados y por qué:
//   sidePanel       → abrir el panel lateral al clic en el icono
//   storage         → chrome.storage.local para historial de publicaciones
//   tabs            → query para encontrar la tab de Facebook, crear nuevas tabs
//   clipboardWrite  → copiar texto al portapapeles desde el sidepanel
//   scripting       → executeScript para auto-rellenar el formulario de Facebook
//   debugger        → SOLO para generar un clic con isTrusted:true en el campo de
//                     etiquetas de Facebook. No hay alternativa: Facebook rechaza
//                     eventos sintéticos (isTrusted:false). No se accede a cookies
//                     de Facebook ni a tokens de sesión. Se detach inmediatamente
//                     tras el clic.
//
// Autenticación: la extensión se comunica con manager.disfracesmary.com
// (y localhost:3001 en desarrollo). Host permissions declaradas en manifest.json.
// credentials: "include" envía automáticamente las cookies de NextAuth y
// CF_Authorization. No se almacena ningún token adicional en la extensión.
// ─────────────────────────────────────────────────────────────────────────────

// Genera un click real (isTrusted: true) usando Chrome DevTools Protocol.
// Los eventos sintéticos (dispatchEvent) tienen isTrusted: false y Facebook los ignora.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "MM_TRUSTED_CLICK") return false;

  const { tabId, x, y } = message as { type: string; tabId: number; x: number; y: number };

  chrome.debugger.attach({ tabId }, "1.3", () => {
    if (chrome.runtime.lastError) {
      // Ya estaba adjuntado — intentar directamente
      dispatchClick();
      return;
    }
    dispatchClick();
  });

  function dispatchClick() {
    const opts = { x, y, button: "left" as const, clickCount: 1, modifiers: 0 };
    chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent",
      { ...opts, type: "mousePressed" },
      () => {
        chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent",
          { ...opts, type: "mouseReleased" },
          () => {
            chrome.debugger.detach({ tabId }, () => {
              sendResponse({ ok: true });
            });
          }
        );
      }
    );
  }

  return true; // indica respuesta asíncrona
});
