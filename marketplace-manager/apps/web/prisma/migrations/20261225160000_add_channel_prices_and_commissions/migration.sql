-- CreateTable: precios por canal
CREATE TABLE "channel_prices" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "salePrice" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "channel_prices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "channel_prices_productId_platform_key" ON "channel_prices"("productId", "platform");
CREATE INDEX "channel_prices_platform_idx" ON "channel_prices"("platform");

ALTER TABLE "channel_prices" ADD CONSTRAINT "channel_prices_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: comisiones por canal
CREATE TABLE "channel_commissions" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "commissionPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fixedFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgShippingCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "channel_commissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "channel_commissions_platform_key" ON "channel_commissions"("platform");

-- Seed default commissions
INSERT INTO "channel_commissions" ("id", "platform", "displayName", "commissionPct", "fixedFee", "avgShippingCost", "updatedAt")
VALUES
  ('cc-fb', 'facebook', 'Facebook Marketplace', 0, 0, 0, CURRENT_TIMESTAMP),
  ('cc-ml', 'mercadolibre', 'MercadoLibre', 13, 0, 95, CURRENT_TIMESTAMP),
  ('cc-web', 'web', 'Tienda Web', 0, 0, 0, CURRENT_TIMESTAMP);
