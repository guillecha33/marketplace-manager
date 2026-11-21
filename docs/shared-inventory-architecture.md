# Arquitectura de inventario compartido
## Disfraces Mary ↔ Publicador de Ventas

> **Estado:** Análisis y propuesta. No implementar hasta autorización de Guille.

---

## 1. Estado actual: doble inventario con sincronización HTTP

```
Disfraces Mary (tienda)          Publicador de Ventas (gestor)
─────────────────────────        ──────────────────────────────
disfraces_mary.products          marketplace.products
  id INT (autoridad)               id TEXT (cuid)
  name, price, stock               title, price, stock
  active BOOL                      status (ACTIVE/PAUSED/...)
  marketplaceId TEXT? ←──────────  disfracesMaryCopyId INT?
  pausedByAdmin BOOL               (referencia lógica, sin FK)
         ↑                                   │
         └───── API HTTP sync ───────────────┘
                POST /api/sync/product
                PATCH /api/sync/product/:id
```

**Flujo actual:**
1. Admin crea producto en Publicador → se persiste en `marketplace.products`
2. `syncCreateProduct()` llama HTTP a DM → DM crea en `disfraces_mary.products`
3. DM devuelve `id` → Publicador guarda en `disfracesMaryCopyId`
4. Cambios de stock/estado → `syncUpdateProduct()` llama HTTP → DM actualiza

**Punto de dolor señalado por Guille:**
> "No hemos eliminado el doble inventario ni conseguido una fuente única de verdad.
> Si la sincronización falla silenciosamente, los datos divergen."

Guille tiene razón. Esta arquitectura es **transitoria**, no definitiva.

---

## 2. Por qué existe el doble inventario (restricciones actuales)

| Restricción | Detalle |
|---|---|
| DM tiene su propio esquema de BD | No podemos cambiar su modelo de datos sin riesgo |
| DM tiene clientes propios | La tienda seguirá existiendo independientemente del Publicador |
| Publicador tiene datos propios | Listings, grupos, borradores — no existen en DM |
| Sin FK cross-schema | Dos schemas en un PG pero sin joins |
| Sin tiempo para fusión en este sprint | El riesgo de regresión en DM es alto |

---

## 3. Opciones para alcanzar fuente única de verdad

### Opción A — Publicador como sistema de registro (recomendada a mediano plazo)

```
marketplace.products        ← ÚNICA fuente de verdad del catálogo
        │
        ├── DM lee vía API HTTP (en lugar de tener su propia copia)
        └── DM escribe stock vía API de Publicador cuando se hace una venta
```

**Ventajas:**
- Un solo lugar donde se gestiona el catálogo
- Publicador controla todo: stock, estado, imágenes

**Desventajas:**
- Requiere refactorizar DM para no tener su propia tabla de productos
- Alto riesgo de regresión en la tienda
- Muchos meses de trabajo

**Viabilidad:** Largo plazo (6+ meses). No para este sprint.

---

### Opción B — DM como sistema de registro (correcta arquitecturalmente)

```
disfraces_mary.products     ← ÚNICA fuente de verdad del catálogo
        │
        ├── Publicador SOLO lee productos de DM vía API
        └── Publicador escribe SOLO sus propios datos (listings, grupos)
            marketplace.products se elimina o queda como cache de lectura
```

**Ventajas:**
- DM ya es la fuente de datos del negocio
- Publicador no necesita saber de stock — lo consulta en tiempo real
- Separación limpia: DM gestiona inventario, Publicador gestiona publicaciones

**Desventajas:**
- Publicador pierde su estado local de productos
- Requiere que DM exponga una API de lectura completa para Publicador
- Listings y drafts siguen referenciando productos de DM por ID

**Viabilidad:** Mediano plazo (2–3 meses). Requiere refactorizar Publicador.

---

### Opción C — Schema compartido con propiedad clara (viable a corto plazo)

```
marketplace.products (Publicador escribe, DM lee)
        ↕ sin sync HTTP — DM accede directamente al schema marketplace
disfraces_mary.listings_view (vista en DM que lee de marketplace.products)
```

**Ventajas:**
- Un solo registro del producto
- Sin sincronización HTTP que pueda fallar

**Desventajas:**
- DM necesita acceso al schema `marketplace` (rompe aislamiento de BD)
- Acoplamiento fuerte entre dos servicios a nivel de DB
- Difícil de desplegar en entornos separados en el futuro

**Viabilidad:** Técnicamente factible pero arquitecturalmente incorrecto.

---

### Opción D — Stock via evento de venta (fix puntual, complementario)

No cambia la arquitectura de doble inventario pero elimina el principal riesgo:
que el stock diverja cuando DM registra una venta y no notifica al Publicador.

```
DM registra venta (OrderItem) → decrementa stock en disfraces_mary.products
                              → llama HTTP PATCH /api/products/:dmId al Publicador
                              → Publicador actualiza su propia copia de stock
```

Esto ya está parcialmente definido en la arquitectura actual. **Falta implementarlo en DM.**

**Viabilidad:** Corto plazo (en este sprint o el siguiente). Sin riesgo de regresión.

---

## 4. Recomendación para los próximos sprints

### Sprint actual (en curso)
- Mantener el doble inventario con sincronización HTTP
- **Documentar explícitamente** que es transitorio (hecho)
- Implementar Opción D: decremento de stock en DM al registrar venta → notificar a Publicador

### Sprint siguiente
- Evaluar Opción B: DM como sistema de registro
- Publicador expone endpoint de lectura de productos de DM
- Publicador deja de tener `marketplace.products` como copia — lo usa como cache con TTL

### Largo plazo
- Decidir entre Opción A (Publicador como SOR) o B (DM como SOR) según el roadmap del negocio
- Esta decisión debe involucrar a los operadores de ambas apps

---

## 5. Riesgos de la arquitectura actual y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|--------|-------------|---------|-----------|
| Sync HTTP falla → stock diverge | Media | Alto | SyncQueue con reintentos; alerta visible en `/api/sync/status` |
| DM borra producto → Publicador tiene `disfracesMaryCopyId` huérfano | Baja | Medio | Verificación antes de sync; log de orphans |
| Stock se vende en DM → Publicador no sabe | Alta | Alto | Implementar evento de venta (Opción D) |
| DM registra precio diferente | Media | Bajo | Publicador es fuente de precio del anuncio, no de la tienda |
| `pausedByAdmin` desincronizado | Baja | Medio | Flag en DM; Publicador no puede sobrescribirlo con stock reposición |

---

## 6. Lo que NO haremos (por ahora)

- ❌ Consultas cross-schema directas entre DM y Publicador (Opción C)
- ❌ FDW (Foreign Data Wrapper)
- ❌ Fusionar el código de ambas apps
- ❌ Eliminar SQLite de Publicador antes de tener staging funcional con PostgreSQL
