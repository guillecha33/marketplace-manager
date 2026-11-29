-- CreateTable: mobile_devices
-- Dispositivos móviles (Android APK) vinculados al catálogo.
-- Independientes de display_devices — credenciales separadas, permisos distintos.

CREATE TABLE "mobile_devices" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "tokenHash"   TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt"  TIMESTAMP(3),
    "revokedAt"   TIMESTAMP(3),

    CONSTRAINT "mobile_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable: mobile_pair_codes
-- Códigos temporales de emparejamiento (8 dígitos, 10 min, uso único).

CREATE TABLE "mobile_pair_codes" (
    "id"          TEXT NOT NULL,
    "codeHash"    TEXT NOT NULL,
    "expiresAt"   TIMESTAMP(3) NOT NULL,
    "usedAt"      TIMESTAMP(3),
    "attempts"    INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "deviceName"  TEXT NOT NULL DEFAULT 'Dispositivo móvil',
    "createdById" TEXT NOT NULL,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mobile_pair_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: tokenHash único
CREATE UNIQUE INDEX "mobile_devices_tokenHash_key" ON "mobile_devices"("tokenHash");

-- CreateIndex: codeHash único
CREATE UNIQUE INDEX "mobile_pair_codes_codeHash_key" ON "mobile_pair_codes"("codeHash");

-- AddForeignKey: mobile_devices → users
ALTER TABLE "mobile_devices"
    ADD CONSTRAINT "mobile_devices_createdById_fkey"
    FOREIGN KEY ("createdById")
    REFERENCES "users"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE;

-- AddForeignKey: mobile_pair_codes → users
ALTER TABLE "mobile_pair_codes"
    ADD CONSTRAINT "mobile_pair_codes_createdById_fkey"
    FOREIGN KEY ("createdById")
    REFERENCES "users"("id")
    ON DELETE RESTRICT
    ON UPDATE CASCADE;
