/**
 * Cliente HTTP para la API de Mercado Libre.
 *
 * Maneja autenticación, rate limits (429 + retry-after), y paginación.
 * Cada método recibe el access_token explícitamente (no hay estado global).
 */

const ML_API_BASE = "https://api.mercadolibre.com";
const ML_AUTH_URL = "https://auth.mercadolibre.com.mx/authorization";
const ML_TOKEN_URL = `${ML_API_BASE}/oauth/token`;

// ─── Tipos ──────────────────────────────────────────────────────────────────

export interface MlTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  user_id: number;
  refresh_token: string;
}

export interface MlUser {
  id: number;
  nickname: string;
  site_id: string;
}

export interface MlOrdersSearchResult {
  results: MlOrder[];
  paging: { total: number; offset: number; limit: number };
}

export interface MlOrder {
  id: number;
  status: string;
  date_created: string;
  date_closed: string | null;
  last_updated: string | null;
  buyer: { id: number; nickname: string };
  order_items: Array<{
    item: { id: string; title: string };
    quantity: number;
    unit_price: number;
    currency_id: string;
  }>;
  total_amount: number;
  paid_amount: number;
  currency_id: string;
  shipping: { id: number | null };
  pack_id: number | null;
}

export interface MlShipment {
  id: number;
  status: string;
  substatus: string | null;
  date_created: string;
  last_updated: string | null;
  tracking_number: string | null;
  tracking_method: string | null;
  shipping_mode: string | null;
  logistic_type: string | null;
  order_id: number;
  receiver_address?: {
    zip_code?: string;
    state?: { name: string };
    city?: { name: string };
  };
}

export interface MlApiError {
  message: string;
  error: string;
  status: number;
  cause?: string[];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function getAppCredentials() {
  const clientId = process.env.ML_APP_ID;
  const clientSecret = process.env.ML_APP_SECRET;
  const redirectUri = process.env.ML_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error(
      "Faltan variables ML_APP_ID, ML_APP_SECRET o ML_REDIRECT_URI"
    );
  }
  return { clientId, clientSecret, redirectUri };
}

async function mlFetch(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
  });

  // Rate limit
  if (response.status === 429) {
    const retryAfter = parseInt(
      response.headers.get("retry-after") || "5",
      10
    );
    const waitMs = Math.min(retryAfter * 1000, 60000);
    await new Promise((r) => setTimeout(r, waitMs));
    return mlFetch(url, options); // Retry una vez
  }

  return response;
}

async function mlAuthenticatedFetch(
  path: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<Response> {
  const url = path.startsWith("http") ? path : `${ML_API_BASE}${path}`;
  return mlFetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "x-format-new": "true",
      ...options.headers,
    },
  });
}

// ─── OAuth ──────────────────────────────────────────────────────────────────

/**
 * Genera la URL de autorización OAuth para redirigir al usuario.
 */
export function buildAuthUrl(state: string): string {
  const { clientId, redirectUri } = getAppCredentials();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
  });
  return `${ML_AUTH_URL}?${params.toString()}`;
}

/**
 * Intercambia un authorization code por tokens.
 */
export async function exchangeCodeForTokens(
  code: string
): Promise<MlTokenResponse> {
  const { clientId, clientSecret, redirectUri } = getAppCredentials();
  const response = await mlFetch(ML_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      code,
    }).toString(),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      `OAuth token exchange failed: ${response.status} ${JSON.stringify(error)}`
    );
  }

  return response.json();
}

/**
 * Renueva tokens usando refresh_token.
 * IMPORTANTE: El refresh token ROTA. El nuevo token reemplaza al anterior.
 */
export async function refreshTokens(
  refreshToken: string
): Promise<MlTokenResponse> {
  const { clientId, clientSecret } = getAppCredentials();
  const response = await mlFetch(ML_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }).toString(),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      `OAuth token refresh failed: ${response.status} ${JSON.stringify(error)}`
    );
  }

  return response.json();
}

// ─── Users ──────────────────────────────────────────────────────────────────

/**
 * Obtiene datos del usuario autenticado.
 */
export async function getAuthenticatedUser(
  accessToken: string
): Promise<MlUser> {
  const response = await mlAuthenticatedFetch("/users/me", accessToken);
  if (!response.ok) {
    throw new Error(`Failed to get ML user: ${response.status}`);
  }
  return response.json();
}

// ─── Orders ─────────────────────────────────────────────────────────────────

/**
 * Busca órdenes de un vendedor con filtros opcionales.
 */
export async function searchOrders(
  accessToken: string,
  sellerId: number,
  options: {
    dateFrom?: string; // ISO 8601
    dateTo?: string;
    status?: string;
    limit?: number;
    offset?: number;
    sort?: "date_desc" | "date_asc";
  } = {}
): Promise<MlOrdersSearchResult> {
  const params = new URLSearchParams({
    seller: sellerId.toString(),
    sort: options.sort || "date_desc",
    limit: (options.limit || 50).toString(),
    offset: (options.offset || 0).toString(),
  });
  if (options.dateFrom) {
    params.set("order.date_created.from", options.dateFrom);
  }
  if (options.dateTo) {
    params.set("order.date_created.to", options.dateTo);
  }
  if (options.status) {
    params.set("order.status", options.status);
  }

  const response = await mlAuthenticatedFetch(
    `/orders/search?${params.toString()}`,
    accessToken
  );

  if (!response.ok) {
    throw new Error(`Failed to search orders: ${response.status}`);
  }

  return response.json();
}

// ─── Shipments ──────────────────────────────────────────────────────────────

/**
 * Obtiene detalles de un envío.
 */
export async function getShipment(
  accessToken: string,
  shipmentId: number
): Promise<MlShipment> {
  const response = await mlAuthenticatedFetch(
    `/shipments/${shipmentId}`,
    accessToken
  );
  if (!response.ok) {
    throw new Error(`Failed to get shipment ${shipmentId}: ${response.status}`);
  }
  return response.json();
}

// ─── Labels ─────────────────────────────────────────────────────────────────

/**
 * Descarga etiqueta(s) de envío en PDF.
 * @returns Buffer con el contenido del PDF
 */
export async function downloadLabel(
  accessToken: string,
  shipmentIds: number[],
  format: "pdf" | "zpl2" = "pdf"
): Promise<Buffer> {
  const params = new URLSearchParams({
    shipment_ids: shipmentIds.join(","),
    response_type: format,
  });

  const response = await mlAuthenticatedFetch(
    `/shipment_labels?${params.toString()}`,
    accessToken
  );

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    console.error(
      `[ML Labels] Download failed: ${response.status} shipments=[${shipmentIds}] body=${errorBody.substring(0, 500)}`
    );
    throw new Error(
      `Failed to download label for shipments [${shipmentIds}]: ${response.status} ${errorBody.substring(0, 200)}`
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Verifica si un buffer comienza con la firma PDF (%PDF-).
 */
export function isPdfValid(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}
