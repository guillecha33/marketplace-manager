# Matriz de permisos por rol

Documento de referencia para el control de acceso del Publicador de Ventas.
Última actualización: 2026-11-21

---

## Roles definidos

| Rol | Descripción |
|-----|-------------|
| **ADMIN** | Acceso completo a todas las operaciones. Rol activo en producción. |
| **VIEWER** | Solo lectura (futuro — no implementado aún). |

> **Producción actual:** únicamente existe el rol `ADMIN`. La autenticación se gestiona
> a través de NextAuth. Los endpoints de sincronización interna (`X-Sync-Key`) son
> independientes de NextAuth y no requieren sesión de usuario.

---

## Mecanismos de autenticación

| Mecanismo | Descripción |
|-----------|-------------|
| `requireSession()` | Verifica sesión NextAuth activa. Retorna 401 si no hay sesión. |
| `requireRole(session, "ADMIN")` | Verifica que el usuario tenga rol ADMIN. Retorna 403 si no. |
| `requireSyncKey(request)` | Valida cabecera `X-Sync-Key` contra `DISFRACES_MARY_SYNC_KEY`. Retorna 401/503 si falla. |
| Público | Sin ninguna verificación de autenticación. |

---

## Matriz de permisos

| Ruta | Método | ADMIN | VIEWER | Mecanismo | Notas |
|------|--------|:-----:|:------:|-----------|-------|
| `/api/products` | GET | ✅ | ❌ | `requireSession` | Lista productos con filtros (search, category, status) |
| `/api/products` | POST | ✅ | ❌ | `requireSession` | Crea producto nuevo |
| `/api/products/[id]` | GET | ✅ | ❌ | `requireSession` | Obtiene producto por ID con listings e imágenes |
| `/api/products/[id]` | PUT | ✅ | ❌ | `requireSession` | Actualiza producto; dispara sync con DM si cambia stock/status |
| `/api/products/[id]` | DELETE | ✅ | ❌ | `requireSession` | Elimina producto (y cascade en DB) |
| `/api/products/[id]/images` | POST | ✅ | ❌ | `requireSession` | Sube imágenes (multipart/form-data, máx. 2 MB/archivo) |
| `/api/products/[id]/images` | PUT | ✅ | ❌ | `requireSession` | Reordena imágenes (array de {imageId, order}) |
| `/api/products/[id]/images` | DELETE | ✅ | ❌ | `requireSession` | Elimina imagen por `?imageId=` |
| `/api/products/[id]/variants` | POST | ✅ | ❌ | `requireSession` | Crea variante (talla/color/stock) |
| `/api/products/[id]/variants` | DELETE | ✅ | ❌ | `requireSession` | Elimina variante por `?variantId=` |
| `/api/generate` | POST | ✅ | ❌ | `requireSession` | Genera copy publicitario con Claude o fallback local |
| `/api/import` | POST | ✅ | ❌ | `requireSession` | Importa productos desde CSV (multipart/form-data) |
| `/api/groups` | GET | ✅ | ❌ | `requireSession` | Lista grupos de publicación |
| `/api/groups` | POST | ✅ | ❌ | `requireSession` | Crea grupo nuevo |
| `/api/groups/[id]` | GET | ✅ | ❌ | `requireSession` | Obtiene grupo por ID |
| `/api/templates` | GET | ✅ | ❌ | `requireSession` | Lista plantillas de publicación |
| `/api/templates` | POST | ✅ | ❌ | `requireSession` | Crea plantilla nueva |
| `/api/drafts` | GET | ✅ | ❌ | `requireSession` | Lista borradores |
| `/api/drafts` | POST | ✅ | ❌ | `requireSession` | Crea borrador |
| `/api/listings` | GET | ✅ | ❌ | `requireSession` | Lista publicaciones con filtros |
| `/api/listings` | POST | ✅ | ❌ | `requireSession` | Crea publicación |
| `/api/listings/[id]` | PUT | ✅ | ❌ | `requireSession` | Actualiza estado/URL de publicación |
| `/api/listings/[id]` | DELETE | ✅ | ❌ | `requireSession` | Elimina publicación |
| `/api/listings/[id]/share` | POST | ✅ | ❌ | `requireSession` | Genera contenido para compartir la publicación |
| `/api/sync/status` | GET | ✅ | ❌ | `requireSession` + `requireRole("ADMIN")` | Consulta estado de la cola de sincronización DM ↔ Publicador |
| `/api/sync/status` | POST | ✅ | ❌ | `requireSession` + `requireRole("ADMIN")` | Procesa cola de sincronización manualmente |
| `/api/quick-add` | GET | ✅ | ❌ | `requireSession` | Verifica disponibilidad de SKU (`?sku=`) |
| `/api/quick-add` | POST | ✅ | ❌ | `requireSession` | Crea producto rápido con variantes (wizard móvil) |
| `/api/auth/[...nextauth]` | GET | 🌐 | 🌐 | Público | Callback y páginas de NextAuth |
| `/api/auth/[...nextauth]` | POST | 🌐 | 🌐 | Público | Sign in/out de NextAuth |

**Leyenda:**
✅ Permitido · ❌ No permitido (retorna 401/403) · 🌐 Público (sin autenticación)

---

## Notas adicionales

### Endpoints de sincronización interna (futuro)

Los endpoints que consuman `requireSyncKey` no requieren sesión NextAuth.
En su lugar, validan la cabecera `X-Sync-Key` contra la variable de entorno
`DISFRACES_MARY_SYNC_KEY`. Estos endpoints están pensados para comunicación
server-to-server entre el sistema de Disfraces Mary y el Publicador.

| Condición | Respuesta |
|-----------|-----------|
| Clave correcta | `null` (pasa) |
| Clave ausente o incorrecta | `401 Unauthorized` |
| Variable de entorno no configurada | `503 Service Unavailable` |

### Notas sobre VIEWER (futuro)

Cuando se implemente el rol `VIEWER`:
- Los métodos GET de productos, listings, grupos y templates deberán permitirse.
- Los métodos POST, PUT y DELETE permanecerán restringidos a ADMIN.
- `/api/generate`, `/api/import` y `/api/sync/status` seguirán siendo ADMIN-only.
