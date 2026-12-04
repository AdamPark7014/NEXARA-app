-- El jefe acepta u objeta cada justificación de salida de zona (decisión 3 de Adam, 30-11-2026; confirmada el
-- 04-12-2026). SOLO AGREGA cuatro columnas que admiten nulo: ninguna fila cambia, sin DROP, UPDATE ni DELETE.
-- Idempotente (IF NOT EXISTS). Para deshacerla: ALTER TABLE "activity_geofence_alerts" DROP COLUMN "revision",
-- DROP COLUMN "revisadoPorId", DROP COLUMN "revisadoAt", DROP COLUMN "notaRevision";

ALTER TABLE "activity_geofence_alerts" ADD COLUMN IF NOT EXISTS "revision" VARCHAR(12);
ALTER TABLE "activity_geofence_alerts" ADD COLUMN IF NOT EXISTS "revisadoPorId" INTEGER;
ALTER TABLE "activity_geofence_alerts" ADD COLUMN IF NOT EXISTS "revisadoAt" TIMESTAMP(3);
ALTER TABLE "activity_geofence_alerts" ADD COLUMN IF NOT EXISTS "notaRevision" VARCHAR(500);
