-- AlterTable: protección de pairing por dispositivo
-- pairingAttempts: contador de intentos fallidos para el código vigente.
-- pairingLockedUntil: timestamp hasta el que el código está bloqueado (= pairingExpiresAt al alcanzar el límite).

ALTER TABLE "display_devices" ADD COLUMN "pairingAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "display_devices" ADD COLUMN "pairingLockedUntil" TIMESTAMP(3);
