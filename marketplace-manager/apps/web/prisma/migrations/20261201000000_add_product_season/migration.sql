-- AddColumn: season en products (aditiva, sin romper datos existentes)
ALTER TABLE "products" ADD COLUMN "season" TEXT NOT NULL DEFAULT '';
