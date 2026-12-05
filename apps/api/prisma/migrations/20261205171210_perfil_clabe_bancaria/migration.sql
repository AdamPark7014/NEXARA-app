-- CLABE de cada empleado para pagar la nómina por dispersión bancaria (FIN-10). Solo agrega columnas nulas.
ALTER TABLE "UserProfile" ADD COLUMN IF NOT EXISTS "clabe" VARCHAR(18);
ALTER TABLE "UserProfile" ADD COLUMN IF NOT EXISTS "banco" VARCHAR(60);
