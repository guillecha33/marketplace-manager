# Mercado Libre OAuth 2.0 — Implementación multicuenta

## Flujo Authorization Code

### 1. Autorización (GET — redirect del browser)
```
GET https://auth.mercadolibre.com.mx/authorization
  ?response_type=code
  &client_id={ML_APP_ID}
  &redirect_uri={ML_REDIRECT_URI}
  &state={CSRF_TOKEN}
```
- `state`: 32 bytes random, hex-encoded. Almacenado en BD con accountSlot + expiración 10 min.
- ML redirige a `{redirect_uri}?code={CODE}&state={STATE}` tras autorización.

### 2. Intercambio de código por tokens (POST — server-side)
```
POST https://api.mercadolibre.com/oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&client_id={ML_APP_ID}
&client_secret={ML_APP_SECRET}
&redirect_uri={ML_REDIRECT_URI}
&code={CODE}
```

### 3. Respuesta
```json
{
  "access_token": "APP_USR-...",
  "token_type": "Bearer",
  "expires_in": 21600,
  "scope": "read write offline_access",
  "user_id": 123456789,
  "refresh_token": "TG-..."
}
```
- `expires_in`: 6 horas (21600 segundos)
- Scopes requeridos: `read`, `write`, `offline_access`
- Sin `offline_access` no se emite refresh token

### 4. Renovación de tokens
```
POST https://api.mercadolibre.com/oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token
&client_id={ML_APP_ID}
&client_secret={ML_APP_SECRET}
&refresh_token={REFRESH_TOKEN}
```

**IMPORTANTE: El refresh token ROTA en cada renovación.** La respuesta incluye un nuevo refresh_token que reemplaza al anterior. El token viejo queda inmediatamente inválido.

## Seguridad de tokens

### Cifrado en reposo
- Access token y refresh token se cifran con AES-256-GCM antes de persistir en PostgreSQL.
- Clave de cifrado: variable de entorno `ML_TOKEN_ENCRYPTION_KEY` (32 bytes, hex).
- Cada token almacena: `{iv}:{authTag}:{ciphertext}` (base64).
- El IV es único por operación de cifrado.

### Protección contra race conditions en renovación
```
1. Adquirir lock por cuenta (UPDATE ... SET refreshLock=now WHERE refreshLock IS NULL)
2. Verificar que el token no fue renovado por otro proceso
3. Llamar /oauth/token con grant_type=refresh_token
4. Actualizar access_token, refresh_token, expiresAt atómicamente
5. Liberar lock
```
Si el lock está activo (otro proceso renovando), esperar hasta 10s y reintentar.

### Renovación proactiva
- Renovar cuando falten < 5 minutos para expiración (`expiresAt - now() < 300s`).
- El worker de consulta verifica antes de cada batch de requests.

## Variables de entorno requeridas

| Variable | Descripción |
|----------|-------------|
| `ML_APP_ID` | Client ID de la app ML |
| `ML_APP_SECRET` | Client Secret de la app ML |
| `ML_REDIRECT_URI` | URL de callback (ej: `https://manager.disfracesmary.com/api/ml-labels/callback`) |
| `ML_TOKEN_ENCRYPTION_KEY` | Clave AES-256 para cifrar tokens (64 chars hex = 32 bytes) |

## Endpoints del módulo

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/ml-labels/auth/[slot]` | Iniciar OAuth para cuenta N (redirect a ML) |
| GET | `/api/ml-labels/callback` | Callback OAuth (recibe code + state) |
| POST | `/api/ml-labels/accounts/[slot]/disconnect` | Desconectar cuenta |
| POST | `/api/ml-labels/accounts/[slot]/reconnect` | Re-iniciar OAuth |
| GET | `/api/ml-labels/accounts` | Lista de cuentas y estado |

## Estados de cuenta

| Estado | Significado |
|--------|-------------|
| `disconnected` | Sin tokens, no conectada |
| `connected` | Tokens válidos, operativa |
| `expired` | Access token expirado, necesita refresh |
| `error` | Error de refresh, necesita reconexión manual |
| `refreshing` | Renovación en progreso |
