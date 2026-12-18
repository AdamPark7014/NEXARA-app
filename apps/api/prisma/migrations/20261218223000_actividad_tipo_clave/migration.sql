-- Modelo único de actividades (Área → Tipo), 18-12-2026. Solo agrega; nada se borra.
ALTER TABLE "Activity" ADD COLUMN IF NOT EXISTS "tipoClave" VARCHAR(48);
