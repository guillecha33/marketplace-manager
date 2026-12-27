# Integraciones externas

## 1. APK Android — DM Floating Publisher

**Repo:** `C:\Users\Trueno\orca\workspaces\Trueno\DM-Floating-Publisher` (Kotlin)
**Auth:** Bearer token → SHA-256 hash verificado contra `MobileDevice.tokenHash`
**Helper:** `lib/mobile-api-auth.ts` → `authenticateMobileDevice()`

### Endpoints móviles
| Ruta | Función |
|------|---------|
| `/api/mobile/products` | Lista con paginación, filtros (category, season, status, condition, search) |
| `/api/mobile/products/[id]` | Detalle con images, variants, season, condition |
| `/api/mobile/categories` | Lista de categorías |
| `/api/mobile/seasons` | Lista de temporadas |
| `/api/mobile/pair` | Consumir código de emparejamiento → recibe token |

### Emparejamiento
1. ADMIN genera código 8 dígitos en `/admin/mobile` → `MobilePairCode` con SHA-256
2. Usuario ingresa código en APK → `POST /api/mobile/pair`
3. Servidor verifica: no expirado, no usado, intentos < 5, IP rate limit
4. Éxito → crea `MobileDevice` con nuevo token, retorna token al dispositivo
5. APK guarda token en `EncryptedSharedPreferences`

### Rate limiting
- Por código: 5 intentos max, bloqueo hasta expiración
- Por IP: `MobilePairIpRateLimit` tabla con SHA-256 del IP, 10 intentos por ventana
- Fallback en memoria si la tabla no existe

## 2. TV Showcase

**Auth:** Device token → SHA-256 hash contra `DisplayDevice.tokenHash`
**Helper:** `lib/display-auth.ts`

### Flujo
1. TV accede a `/display/setup` → muestra código de vinculación
2. ADMIN acepta en `/showcase/devices`
3. TV recibe token y accede a `/display/player`
4. Player llama `/api/display/playlist` → recibe slides con URLs proxy
5. Imágenes servidas via `/api/display/assets/[slideId]` (proxy autenticado)

### Programación de horarios
- `Presentation` tiene: season, startTime, endTime, activeDays, priority
- `/api/display/playlist` selecciona por horario + día + prioridad
- Fallback a presentación sin restricciones

## 3. Sincronización disfracesmary.com

**Auth:** JWT admin guardado como `DISFRACES_MARY_JWT` en env
**Lógica:** `lib/store-sync.ts`, `lib/disfraces-mary-sync.ts`

### Pull (Tienda → Manager)
- `POST /api/sync/pull`
- Importa productos de WooCommerce REST API
- Vincula con `Product.disfracesMaryCopyId`
- Importa imágenes y variantes
- Idempotente (actualiza sin duplicar)

### Push (Manager → Tienda)
- `POST /api/sync/push`
- Envía/actualiza producto en WooCommerce
- Crea nuevo si no existe (HTTP 201)

### Cola
- `SyncQueue` con reintentos (max 3), backoff exponencial
- Worker `processSyncQueue` procesa cola
- Errores generan notificación automática

### Validación completada
Re-sync, push, pull, actualización de precios/stock, imágenes, variantes — todo verificado (25 dic 2026).

## 4. Chrome Extension (MV3)

**Directorio:** `marketplace-manager/apps/extension/`
**Interacción:** `POST /api/listings/[id]/share` para registrar compartida a grupo
**Auth:** Usa la sesión NextAuth del browser (mismo dominio)

## 5. Claude AI (Asistente)

**Endpoint:** `POST /api/chat`
**SDK:** `@anthropic-ai/sdk` → Claude Haiku 4.5
**Herramientas:** 11 tools en `lib/ai/business-tools.ts`:
- getRecentSales, getTopProducts, getProfitability, getInventoryStatus
- getExpensesSummary, getProductsWithoutMovement, searchProducts
- getTopCustomers, getProductsWithoutContent, getRecentListings, getBusinessSummary

**Fallback:** Si no hay `ANTHROPIC_API_KEY`, respuestas estáticas sin IA.
**Seguridad:** Nunca SQL arbitrario. Solo queries controladas via herramientas.
