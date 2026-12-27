/**
 * Gestión de tokens OAuth de Mercado Libre.
 *
 * Funciones:
 * - Renovación proactiva con lock atómico (evita race conditions)
 * - Cifrado/descifrado transparente
 * - Lectura segura de access_token válido
 */
import { db } from "@/lib/db";
import { encryptToken, decryptToken } from "./crypto";
import { refreshTokens } from "./ml-api-client";

const REFRESH_BUFFER_MS = 5 * 60 * 1000; // Renovar si expira en < 5 min
const LOCK_TIMEOUT_MS = 30 * 1000; // Lock expira en 30s (protección deadlock)

/**
 * Obtiene un access token válido para una cuenta.
 * Si el token está por expirar, lo renueva atómicamente.
 * @returns access token descifrado o null si la cuenta no está conectada
 */
export async function getValidAccessToken(
  accountId: string
): Promise<string | null> {
  const account = await db.mercadoLibreAccount.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      accessTokenEnc: true,
      refreshTokenEnc: true,
      tokenExpiresAt: true,
      status: true,
      refreshLock: true,
    },
  });

  if (!account || !account.accessTokenEnc || !account.refreshTokenEnc) {
    return null;
  }

  if (account.status === "disconnected" || account.status === "error") {
    return null;
  }

  const now = new Date();
  const expiresAt = account.tokenExpiresAt
    ? new Date(account.tokenExpiresAt)
    : new Date(0);

  // Token todavía válido (con buffer)
  if (expiresAt.getTime() - now.getTime() > REFRESH_BUFFER_MS) {
    return decryptToken(account.accessTokenEnc);
  }

  // Necesita renovación — intentar adquirir lock
  return attemptTokenRefresh(account.id);
}

/**
 * Renueva tokens con lock atómico para evitar race conditions.
 * Si otro proceso ya está renovando, espera hasta 10s.
 */
async function attemptTokenRefresh(accountId: string): Promise<string | null> {
  const now = new Date();
  const lockDeadline = new Date(now.getTime() - LOCK_TIMEOUT_MS);

  // Intentar adquirir lock (UPDATE WHERE refreshLock IS NULL OR expired)
  const locked = await db.mercadoLibreAccount.updateMany({
    where: {
      id: accountId,
      OR: [
        { refreshLock: null },
        { refreshLock: { lt: lockDeadline } }, // Lock expirado
      ],
    },
    data: { refreshLock: now, status: "refreshing" },
  });

  if (locked.count === 0) {
    // Otro proceso está renovando — esperar y reintentar
    await new Promise((r) => setTimeout(r, 3000));
    const refreshed = await db.mercadoLibreAccount.findUnique({
      where: { id: accountId },
      select: { accessTokenEnc: true, status: true },
    });
    if (refreshed?.accessTokenEnc && refreshed.status === "connected") {
      return decryptToken(refreshed.accessTokenEnc);
    }
    return null;
  }

  // Lock adquirido — renovar
  try {
    const account = await db.mercadoLibreAccount.findUnique({
      where: { id: accountId },
      select: { refreshTokenEnc: true },
    });

    if (!account?.refreshTokenEnc) {
      await releaseLock(accountId, "error", "No refresh token");
      return null;
    }

    const currentRefreshToken = decryptToken(account.refreshTokenEnc);
    const tokenResponse = await refreshTokens(currentRefreshToken);

    // Actualización atómica — el refresh token ROTA
    const newExpiresAt = new Date(
      Date.now() + tokenResponse.expires_in * 1000
    );

    await db.mercadoLibreAccount.update({
      where: { id: accountId },
      data: {
        accessTokenEnc: encryptToken(tokenResponse.access_token),
        refreshTokenEnc: encryptToken(tokenResponse.refresh_token),
        tokenExpiresAt: newExpiresAt,
        tokenScope: tokenResponse.scope,
        status: "connected",
        refreshLock: null,
        lastError: null,
        lastErrorAt: null,
      },
    });

    return tokenResponse.access_token;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    await releaseLock(accountId, "error", msg);
    return null;
  }
}

async function releaseLock(
  accountId: string,
  status: string,
  errorMsg: string
) {
  await db.mercadoLibreAccount.update({
    where: { id: accountId },
    data: {
      refreshLock: null,
      status,
      lastError: errorMsg,
      lastErrorAt: new Date(),
    },
  });
}

/**
 * Obtiene el mlUserId (seller ID) de una cuenta.
 */
export async function getAccountSellerId(
  accountId: string
): Promise<number | null> {
  const account = await db.mercadoLibreAccount.findUnique({
    where: { id: accountId },
    select: { mlUserId: true },
  });
  return account?.mlUserId ? Number(account.mlUserId) : null;
}
