-- Quién puso cada multa (auditoría 19-12-2026): quien la puso no la aprueba. Columna nueva, sin tocar datos.
ALTER TABLE "fines" ADD COLUMN IF NOT EXISTS "creadoPorId" INTEGER;
