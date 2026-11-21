"use client";
import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        // Verificar actualizaciones cada vez que la app vuelve a primer plano
        registration.addEventListener("updatefound", () => {
          const newSw = registration.installing;
          if (!newSw) return;

          newSw.addEventListener("statechange", () => {
            if (newSw.state === "installed" && navigator.serviceWorker.controller) {
              // Hay una nueva versión disponible — recargar silenciosamente
              window.location.reload();
            }
          });
        });
      })
      .catch((err) => console.error("[SW] registro fallido:", err));
  }, []);

  return null;
}
