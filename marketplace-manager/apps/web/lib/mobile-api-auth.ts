/**
 * Autenticación compartida para rutas de la API móvil.
 * Separa la lógica de autenticación de los route handlers.
 */
import { db } from "@/lib/db";
import { extractBearerToken, hashToken } from "@/lib/mobile-auth";

export type AuthenticatedDevice = { id: string; lastSeenAt: Date | null };

/**
 * Valida el Bearer token del header Authorization contra la BD.
 * Retorna el dispositivo autenticado o null si el token es inválido/revocado.
 */
export async function authenticateMobileDevice(
  authHeader: string | null
): Promise<AuthenticatedDevice | null> {
  const token = extractBearerToken(authHeader);
  if (!token) return null;
  const tokenHash = hashToken(token);
  return db.mobileDevice.findFirst({
    where: { tokenHash, revokedAt: null },
    select: { id: true, lastSeenAt: true },
  });
}
