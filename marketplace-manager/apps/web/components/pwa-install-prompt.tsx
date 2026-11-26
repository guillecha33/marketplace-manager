"use client";

import { useEffect, useState } from "react";

const DISMISSED_KEY = "pwa-install-dismissed";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  // Safari en iOS no tiene CriOS (Chrome) ni FxiOS (Firefox)
  const isSafari = /safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|mercury/i.test(ua);
  return isIos && isSafari;
}

function isAlreadyInstalled(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigator as any).standalone === true
  );
}

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // No mostrar si ya fue descartado por el usuario
    if (localStorage.getItem(DISMISSED_KEY) === "1") return;
    // No mostrar si ya está instalado como PWA
    if (isAlreadyInstalled()) return;

    // iOS Safari: no hay beforeinstallprompt, mostrar instrucciones manuales
    if (isIosSafari()) {
      setShowIosHint(true);
      setVisible(true);
      return;
    }

    // Android/Chrome: escuchar el evento nativo
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  function dismiss() {
    localStorage.setItem(DISMISSED_KEY, "1");
    setVisible(false);
  }

  async function install() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setVisible(false);
    } else {
      dismiss();
    }
    setDeferredPrompt(null);
  }

  if (!visible) return null;

  return (
    <div
      role="banner"
      className="fixed bottom-16 md:bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-80 z-50
                 bg-white border border-purple-200 rounded-xl shadow-lg p-4
                 flex items-start gap-3"
    >
      {/* Icono */}
      <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center text-xl">
        📦
      </div>

      {/* Contenido */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-900">Instalar app</p>
        {showIosHint ? (
          <p className="text-xs text-gray-500 mt-0.5">
            Toca <strong>Compartir</strong> y luego <strong>Añadir a inicio</strong>
          </p>
        ) : (
          <>
            <p className="text-xs text-gray-500 mt-0.5">
              Accede más rápido desde tu pantalla de inicio
            </p>
            <button
              onClick={install}
              className="mt-2 text-xs font-medium text-white bg-purple-600 hover:bg-purple-700
                         px-3 py-1 rounded-md transition-colors"
            >
              Instalar
            </button>
          </>
        )}
      </div>

      {/* Cerrar */}
      <button
        onClick={dismiss}
        aria-label="Cerrar"
        className="flex-shrink-0 text-gray-400 hover:text-gray-600 transition-colors"
      >
        ✕
      </button>
    </div>
  );
}
