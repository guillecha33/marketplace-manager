-- DropForeignKey
ALTER TABLE "products" DROP CONSTRAINT "products_createdById_fkey";

-- CreateTable
CREATE TABLE "mercadolibre_accounts" (
    "id" TEXT NOT NULL,
    "slot" INTEGER NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "browserRef" TEXT NOT NULL DEFAULT '',
    "mlUserId" BIGINT,
    "mlNickname" TEXT,
    "mlSiteId" TEXT NOT NULL DEFAULT 'MLM',
    "accessTokenEnc" TEXT,
    "refreshTokenEnc" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "tokenScope" TEXT,
    "refreshLock" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'disconnected',
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "autoDownload" BOOLEAN NOT NULL DEFAULT true,
    "autoPrint" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "disconnectedAt" TIMESTAMP(3),

    CONSTRAINT "mercadolibre_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_orders" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "mlOrderId" BIGINT NOT NULL,
    "mlPackId" BIGINT,
    "status" TEXT NOT NULL,
    "buyerNickname" TEXT NOT NULL DEFAULT '',
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currencyId" TEXT NOT NULL DEFAULT 'MXN',
    "mlShipmentId" BIGINT,
    "shipmentStatus" TEXT,
    "shippingMode" TEXT,
    "trackingNumber" TEXT,
    "logisticType" TEXT,
    "mlDateCreated" TIMESTAMP(3) NOT NULL,
    "mlDateClosed" TIMESTAMP(3),
    "mlLastUpdated" TIMESTAMP(3),
    "dispatchDeadline" TIMESTAMP(3),
    "itemsSummary" TEXT NOT NULL DEFAULT '[]',
    "labelAvailable" BOOLEAN NOT NULL DEFAULT false,
    "labelDownloaded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ml_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_labels" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "mlShipmentId" BIGINT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'pdf2',
    "originalKey" TEXT,
    "originalProvider" TEXT,
    "originalSizeBytes" INTEGER,
    "originalValid" BOOLEAN NOT NULL DEFAULT true,
    "printKey" TEXT,
    "printProvider" TEXT,
    "printProfileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'downloaded',
    "downloadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "preparedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ml_labels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_print_jobs" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "agentId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "printerName" TEXT,
    "printProfileId" TEXT,
    "spoolerJobId" TEXT,
    "printedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "errorCode" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "nextRetryAt" TIMESTAMP(3),
    "isReprint" BOOLEAN NOT NULL DEFAULT false,
    "reprintRequestedBy" TEXT,
    "originalJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ml_print_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_print_events" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "agentId" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ml_print_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_print_agents" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Agente Local',
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'offline',
    "lastHeartbeatAt" TIMESTAMP(3),
    "lastErrorAt" TIMESTAMP(3),
    "lastError" TEXT,
    "version" TEXT,
    "printerName" TEXT,
    "printerStatus" TEXT,
    "pollingIntervalMs" INTEGER NOT NULL DEFAULT 30000,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ml_print_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_printer_configs" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Default',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "paperSize" TEXT NOT NULL DEFAULT 'letter',
    "orientation" TEXT NOT NULL DEFAULT 'portrait',
    "labelsPerSheet" INTEGER NOT NULL DEFAULT 2,
    "scale" DOUBLE PRECISION NOT NULL DEFAULT 1.3,
    "separation" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "rotation" INTEGER NOT NULL DEFAULT 0,
    "marginTop" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "marginRight" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "marginBottom" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "marginLeft" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ml_printer_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_sync_runs" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "ordersFound" INTEGER NOT NULL DEFAULT 0,
    "ordersNew" INTEGER NOT NULL DEFAULT 0,
    "ordersUpdated" INTEGER NOT NULL DEFAULT 0,
    "labelsDownloaded" INTEGER NOT NULL DEFAULT 0,
    "labelsQueued" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "errorDetails" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'running',

    CONSTRAINT "ml_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ml_oauth_states" (
    "id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "accountSlot" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ml_oauth_states_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mercadolibre_accounts_slot_key" ON "mercadolibre_accounts"("slot");

-- CreateIndex
CREATE UNIQUE INDEX "mercadolibre_accounts_mlUserId_key" ON "mercadolibre_accounts"("mlUserId");

-- CreateIndex
CREATE INDEX "ml_orders_accountId_mlDateCreated_idx" ON "ml_orders"("accountId", "mlDateCreated");

-- CreateIndex
CREATE INDEX "ml_orders_shipmentStatus_idx" ON "ml_orders"("shipmentStatus");

-- CreateIndex
CREATE INDEX "ml_orders_labelAvailable_idx" ON "ml_orders"("labelAvailable");

-- CreateIndex
CREATE UNIQUE INDEX "ml_orders_accountId_mlOrderId_key" ON "ml_orders"("accountId", "mlOrderId");

-- CreateIndex
CREATE INDEX "ml_labels_status_idx" ON "ml_labels"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ml_labels_accountId_mlShipmentId_key" ON "ml_labels"("accountId", "mlShipmentId");

-- CreateIndex
CREATE INDEX "ml_print_jobs_status_idx" ON "ml_print_jobs"("status");

-- CreateIndex
CREATE INDEX "ml_print_jobs_agentId_idx" ON "ml_print_jobs"("agentId");

-- CreateIndex
CREATE INDEX "ml_print_jobs_priority_createdAt_idx" ON "ml_print_jobs"("priority", "createdAt");

-- CreateIndex
CREATE INDEX "ml_print_events_jobId_createdAt_idx" ON "ml_print_events"("jobId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ml_print_agents_tokenHash_key" ON "ml_print_agents"("tokenHash");

-- CreateIndex
CREATE INDEX "ml_sync_runs_accountId_startedAt_idx" ON "ml_sync_runs"("accountId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ml_oauth_states_state_key" ON "ml_oauth_states"("state");

-- CreateIndex
CREATE INDEX "ml_oauth_states_state_idx" ON "ml_oauth_states"("state");

-- CreateIndex
CREATE INDEX "ml_oauth_states_expiresAt_idx" ON "ml_oauth_states"("expiresAt");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_orders" ADD CONSTRAINT "ml_orders_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "mercadolibre_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_labels" ADD CONSTRAINT "ml_labels_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "mercadolibre_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_labels" ADD CONSTRAINT "ml_labels_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ml_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_print_jobs" ADD CONSTRAINT "ml_print_jobs_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "mercadolibre_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_print_jobs" ADD CONSTRAINT "ml_print_jobs_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "ml_labels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_print_jobs" ADD CONSTRAINT "ml_print_jobs_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "ml_print_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_print_events" ADD CONSTRAINT "ml_print_events_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ml_print_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ml_sync_runs" ADD CONSTRAINT "ml_sync_runs_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "mercadolibre_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
