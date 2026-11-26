/**
 * Configuración de la URL de la API de Marketplace Manager.
 *
 * La URL base se resuelve en este orden:
 *   1. chrome.storage.local ("apiUrl") — permite sobrescribir en tiempo de ejecución
 *   2. Variable de entorno de build VITE_API_URL — se fija al compilar
 *   3. Fallback a https://manager.disfracesmary.com (producción)
 *
 * Para desarrollo, configurar desde la DevTools de la extensión:
 *   chrome.storage.local.set({ apiUrl: "http://localhost:3001" })
 *
 * O compilar con:
 *   VITE_API_URL=http://localhost:3001 pnpm build
 */

const BUILD_DEFAULT = import.meta.env.VITE_API_URL as string | undefined;
const FALLBACK = "https://manager.disfracesmary.com";

let _cached: string | null = null;

/** Devuelve la URL base del servidor (sin barra final). */
export async function getApiBase(): Promise<string> {
  if (_cached) return _cached;

  const safeDefault = (BUILD_DEFAULT ?? FALLBACK).replace(/\/$/, "");

  try {
    const result = await chrome.storage.local.get("apiUrl");
    const stored = result["apiUrl"] as string | undefined;

    if (stored) {
      // Validar antes de usar: si la URL almacenada apunta a un dominio no
      // autorizado (p.ej. por manipulación directa de chrome.storage sin pasar
      // por setApiBase), caer al default seguro en lugar de enviar credenciales
      // a un destino desconocido.
      try {
        validateApiUrl(stored);
        _cached = stored.replace(/\/$/, "");
      } catch {
        _cached = safeDefault;
      }
    } else {
      _cached = safeDefault;
    }
  } catch {
    _cached = safeDefault;
  }

  return _cached;
}

/**
 * Hostnames autorizados para la URL de la API.
 * Evita que un valor manipulado en chrome.storage envíe credenciales a dominios no confiables.
 */
const ALLOWED_HOSTNAMES = ["localhost", "127.0.0.1", "manager.disfracesmary.com"];

/**
 * Valida que la URL apunte a un dominio autorizado.
 * Lanza un error si la URL no es válida o el hostname no está en la lista permitida.
 */
export function validateApiUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`URL de API inválida: "${url}"`);
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`Protocolo no permitido en URL de API: ${parsed.protocol}`);
  }

  const isAllowed = ALLOWED_HOSTNAMES.some(
    (h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`)
  );
  if (!isAllowed) {
    throw new Error(
      `Hostname no autorizado: "${parsed.hostname}". Las credenciales solo se envían a dominios de confianza.`
    );
  }
}

/** Sobrescribe la URL de la API y la persiste en storage. */
export async function setApiBase(url: string): Promise<void> {
  validateApiUrl(url); // lanza si el hostname no está en la lista permitida
  _cached = url.replace(/\/$/, "");
  await chrome.storage.local.set({ apiUrl: _cached });
}

/** Limpia la URL sobrescrita (vuelve al default de build). */
export async function resetApiBase(): Promise<void> {
  _cached = null;
  await chrome.storage.local.remove("apiUrl");
}
