/**
 * Utilidades de autenticación y autorización para rutas de API.
 *
 * Uso en un route handler:
 *   const session = await requireSession();
 *   if (session instanceof Response) return session;   // 401 automático
 *
 * Para verificar rol:
 *   const authError = requireRole(session, "ADMIN");
 *   if (authError) return authError;
 */
import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";
import type { Session } from "next-auth";

/** Respuesta 401 estándar para rutas de API */
function unauthorized() {
  return NextResponse.json(
    { error: "No autenticado. Inicia sesión para continuar." },
    { status: 401 }
  );
}

/** Respuesta 403 estándar para rutas de API */
function forbidden(role?: string) {
  return NextResponse.json(
    {
      error: "No autorizado.",
      ...(role && { required: role }),
    },
    { status: 403 }
  );
}

/**
 * Obtiene la sesión activa. Retorna la sesión o un Response 401.
 * Usar con `if (session instanceof Response) return session;`
 */
export async function requireSession(): Promise<Session | Response> {
  const session = await auth();
  if (!session?.user) return unauthorized();
  return session;
}

/**
 * Verifica que la sesión tenga el rol requerido.
 * Retorna null si está autorizado, o un Response 403 si no.
 */
export function requireRole(
  session: Session,
  role: string
): NextResponse | null {
  const userRole = (session.user as { role?: string }).role;
  if (userRole !== role) return forbidden(role);
  return null;
}

/**
 * Verifica autenticación de endpoints de sincronización internos (DM ↔ Publicador).
 * Usa la cabecera X-Sync-Key independiente de NextAuth.
 * Retorna null si es válido, o un Response 401/403 si no.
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

  const headerKey = "headers" in request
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
