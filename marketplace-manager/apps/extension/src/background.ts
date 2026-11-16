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
