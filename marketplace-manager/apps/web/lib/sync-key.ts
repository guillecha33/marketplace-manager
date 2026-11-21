/**
 * Verificación de la clave de sincronización interna (DM ↔ Publicador).
 * Archivo separado de api-auth.ts para poder ser testeado sin depender de next-auth.
 */
import { NextResponse } from "next/server";

/**
 * Verifica autenticación de endpoints de sincronización internos.
 * Usa la cabecera X-Sync-Key independiente de NextAuth.
 * Retorna null si es válido, o un Response 401/503 si no.
 */
export function requireSyncKey(
  request: Request | { headers: Headers }
): NextResponse | null {
  const syncKey = process.env.DISFRACES_MARY_SYNC_KEY;
  if (!syncKey) {
    return NextResponse.json(
      { error: "Sincronización no configurada en el servidor." },
      { status: 503 }
    );
  }

  const headerKey =
    "headers" in request
      ? (request as { headers: Headers }).headers.get("x-sync-key")
      : null;

  if (!headerKey || headerKey !== syncKey) {
    return NextResponse.json(
      { error: "Clave de sincronización inválida o ausente." },
      { status: 401 }
    );
  }

  return null;
}
