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

// requireSyncKey vive en lib/sync-key.ts (sin dependencia de next-auth)
// para poder testearse de forma aislada. Se re-exporta aquí por conveniencia.
export { requireSyncKey } from "@/lib/sync-key";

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
 * Verifica que la sesión tenga uno de los roles permitidos.
 * Retorna null si está autorizado, o un Response 403 si no.
 */
export function requireAnyRole(
  session: Session,
  roles: string[]
): NextResponse | null {
  const userRole = (session.user as { role?: string }).role;
  if (!userRole || !roles.includes(userRole)) {
    return forbidden(roles.join(" | "));
  }
  return null;
}
