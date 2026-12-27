# Base de datos — Modelos Prisma

**Schema:** `marketplace-manager/apps/web/prisma/schema.prisma`
**BD:** PostgreSQL 16 vía Prisma ORM. IDs: CUID strings. Tablas: `@@map("snake_case")`.

## Modelos por módulo (39 total)

### Catálogo (5)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `Product` | `products` | sku (unique), title, price, salePrice, costPrice, stock, lowStockThreshold, condition (new/used), season, category, status, deletedAt (soft delete), disfracesMaryCopyId |
| `ProductImage` | `product_images` | url, key, provider (local/spaces), order, isCover |
| `ProductVariant` | `product_variants` | size, color, stock, sku |
| `ProductAuditLog` | `product_audit_logs` | action (price_change/stock_change/soft_delete/restore/publish), oldValue, newValue (JSON) |
| `PriceHistory` | `price_histories` | price, salePrice, costPrice, source, changedById |

### Publicaciones (6)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `Template` | `templates` | name, titleTpl, descTpl, platform (facebook/mercadolibre/web/general) |
| `ListingDraft` | `listing_drafts` | title, description, platform, templateId |
| `Listing` | `listings` | fbUrl, externalUrl, platform, status (PENDING/PUBLISHED/PAUSED/SOLD/NEEDS_UPDATE) |
| `Group` | `groups` | name, fbUrl, city, categories, rules, active |
| `ListingGroup` | `listing_groups` | listingId, groupId, sharedAt, status |
| `PublishQueue` | `publish_queue` | platform, status (queued/ready/published/failed/cancelled), scheduledAt, attempts, maxAttempts, lastError, resultUrl |

### Multicanal (2)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `ChannelPrice` | `channel_prices` | productId+platform (unique), price, salePrice |
| `ChannelCommission` | `channel_commissions` | platform (unique), commissionPct, fixedFee, avgShippingCost |

### Inventario (3)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `InventoryMovement` | `inventory_movements` | type (in/out/adjustment), quantity, previousStock, newStock, reason (purchase/sale/return/adjustment/sync/damage/initial/transfer) |
| `Supplier` | `suppliers` | name, contactName, email, phone |
| `PurchaseOrder` + `PurchaseOrderItem` | `purchase_orders` / `purchase_order_items` | status (draft/ordered/partial/received/cancelled), items con quantity, unitCost, receivedQty |

### Comercio (5)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `Order` + `OrderItem` | `orders` / `order_items` | number, status (pending/preparing/shipped/delivered/cancelled), paymentStatus, discount |
| `Customer` | `customers` | name, phone, email, address |
| `Expense` | `expenses` | description, amount, category (inventory/shipping/advertising/rent/services/materials), paymentMethod |
| `Return` | `returns` | type (refund/exchange/credit), status (pending/approved/rejected/completed), reason, amount, evidence, stockReturned |

### Marketing (4)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `Campaign` + `CampaignProduct` | `campaigns` | name, startDate, endDate, budget |
| `Promotion` + `PromotionProduct` | `promotions` | code (unique), type (percentage/fixed/bogo), discount, startDate, endDate, maxUses |
| `ShortLink` | `short_links` | slug (unique), targetUrl, utm params, expiresAt, active |
| `LinkClick` | `link_clicks` | referrer, userAgent, device, country |

### TV Showcase (3)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `Presentation` | `presentations` | name, publishedAt, season, startTime, endTime, activeDays, priority |
| `Slide` | `slides` | type (product/image), order, durationMs, productId o imageUrl/imageKey |
| `DisplayDevice` | `display_devices` | tokenHash, pairingCodeHash, pairingExpiresAt, active, lastSeenAt |

### Mobile (3)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `MobileDevice` | `mobile_devices` | tokenHash, name, revokedAt |
| `MobilePairCode` | `mobile_pair_codes` | codeHash, expiresAt, usedAt, attempts, lockedUntil |
| `MobilePairIpRateLimit` | `mobile_pair_ip_rate_limits` | ipHash (PK), attempts, resetAt |

### Sistema (5)
| Modelo | Tabla | Campos clave |
|--------|-------|-------------|
| `User` | `users` | email (unique), name, passwordHash, role (ADMIN/CATALOG_MANAGER) |
| `Notification` | `notifications` | userId (null=broadcast), type, title, message, link, read |
| `SyncQueue` | `sync_queue` | operation, status (PENDING/DONE/FAILED), attempts, maxAttempts |
| `SyncLog` | `sync_logs` | direction, operation, status, details |
| `PendingStorageCleanup` | `pending_storage_cleanups` | key, provider, reason, attempts, claimedAt, nextRetryAt |

## Migraciones (29)

Directorio: `prisma/migrations/`. Desde `20261121225209_init_pg` hasta `20261226020000_add_presentation_scheduling`.

Regla: nunca eliminar migraciones existentes. Crear nuevas con `prisma migrate dev --name`.
