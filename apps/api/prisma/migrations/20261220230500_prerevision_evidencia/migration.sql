-- Revisión previa de evidencia con IA (Adam, 20-12-2026): la lectura de Haiku por envío y cuándo se hizo.
ALTER TABLE "activity_evidences" ADD COLUMN IF NOT EXISTS "prerevision" JSONB;
ALTER TABLE "activity_evidences" ADD COLUMN IF NOT EXISTS "prerevisionAt" TIMESTAMP(3);
