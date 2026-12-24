-- Persist pairing rate-limit windows without storing raw IP addresses.
CREATE TABLE "mobile_pair_ip_rate_limits" (
    "ipHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mobile_pair_ip_rate_limits_pkey" PRIMARY KEY ("ipHash")
);

CREATE INDEX "mobile_pair_ip_rate_limits_resetAt_idx"
    ON "mobile_pair_ip_rate_limits"("resetAt");
