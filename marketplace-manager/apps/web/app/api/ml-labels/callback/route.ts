/**
 * GET /api/ml-labels/callback — Callback OAuth de Mercado Libre.
 *
 * Recibe ?code=X&state=Y, verifica CSRF, intercambia code por tokens,
 * consulta /users/me, persiste tokens cifrados.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { encryptToken } from "@/lib/ml-labels/crypto";
import {
  exchangeCodeForTokens,
  getAuthenticatedUser,
} from "@/lib/ml-labels/ml-api-client";

function getBaseUrl(req: NextRequest): string {
  // Usar NEXTAUTH_URL como base canónica (evita 0.0.0.0 en producción)
  if (process.env.NEXTAUTH_URL) return process.env.NEXTAUTH_URL;
  const proto = req.headers.get("x-forwarded-proto") || "https";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "localhost:3001";
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  // ML redirige con ?error= si el usuario rechaza
  if (error) {
    return NextResponse.redirect(
      new URL("/ml-labels/accounts?error=oauth_denied", getBaseUrl(req))
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      new URL("/ml-labels/accounts?error=missing_params", getBaseUrl(req))
    );
  }

  // Verificar state CSRF
  const oauthState = await db.mlOAuthState.findUnique({ where: { state } });
  if (!oauthState) {
    return NextResponse.redirect(
      new URL("/ml-labels/accounts?error=invalid_state", getBaseUrl(req))
    );
  }

  // Verificar expiración y uso
  if (oauthState.usedAt || new Date() > oauthState.expiresAt) {
    return NextResponse.redirect(
      new URL("/ml-labels/accounts?error=state_expired", getBaseUrl(req))
    );
  }

  // Marcar state como usado
  await db.mlOAuthState.update({
    where: { id: oauthState.id },
    data: { usedAt: new Date() },
  });

  const slot = oauthState.accountSlot;

  try {
    // Intercambiar code por tokens
    const tokenResponse = await exchangeCodeForTokens(code);

    // Consultar usuario de ML
    const mlUser = await getAuthenticatedUser(tokenResponse.access_token);

    const expiresAt = new Date(
      Date.now() + tokenResponse.expires_in * 1000
    );

    // Persistir tokens cifrados
    await db.mercadoLibreAccount.update({
      where: { slot },
      data: {
        mlUserId: BigInt(tokenResponse.user_id),
        mlNickname: mlUser.nickname,
        mlSiteId: mlUser.site_id || "MLM",
        accessTokenEnc: encryptToken(tokenResponse.access_token),
        refreshTokenEnc: encryptToken(tokenResponse.refresh_token),
        tokenExpiresAt: expiresAt,
        tokenScope: tokenResponse.scope,
        status: "connected",
        lastError: null,
        lastErrorAt: null,
        disconnectedAt: null,
        refreshLock: null,
      },
    });

    return NextResponse.redirect(
      new URL(`/ml-labels/accounts?connected=${slot}`, getBaseUrl(req))
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[ML OAuth callback] slot=${slot} error:`, msg);

    // Registrar error en la cuenta
    await db.mercadoLibreAccount.update({
      where: { slot },
      data: {
        status: "error",
        lastError: msg.substring(0, 500),
        lastErrorAt: new Date(),
      },
    });

    return NextResponse.redirect(
      new URL(`/ml-labels/accounts?error=token_exchange&slot=${slot}`, getBaseUrl(req))
    );
  }
}
