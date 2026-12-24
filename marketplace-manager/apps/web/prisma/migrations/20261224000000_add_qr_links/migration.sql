CREATE TABLE "short_links" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL DEFAULT 'otro',
    "campaign" TEXT NOT NULL DEFAULT '',
    "utmSource" TEXT NOT NULL DEFAULT '',
    "utmMedium" TEXT NOT NULL DEFAULT '',
    "utmContent" TEXT NOT NULL DEFAULT '',
    "utmTerm" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "clicks" INT NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "short_links_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "short_links_slug_key" ON "short_links"("slug");
CREATE INDEX "short_links_slug_idx" ON "short_links"("slug");
CREATE INDEX "short_links_active_idx" ON "short_links"("active");
CREATE INDEX "short_links_campaign_idx" ON "short_links"("campaign");
ALTER TABLE "short_links" ADD CONSTRAINT "short_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "link_clicks" (
    "id" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "referer" TEXT,
    "userAgent" TEXT,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "link_clicks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "link_clicks_linkId_idx" ON "link_clicks"("linkId");
CREATE INDEX "link_clicks_createdAt_idx" ON "link_clicks"("createdAt");
ALTER TABLE "link_clicks" ADD CONSTRAINT "link_clicks_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "short_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;
