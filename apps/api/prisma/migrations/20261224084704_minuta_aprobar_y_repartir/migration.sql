-- «Aprobar y repartir» la minuta con 10 segundos para deshacer (24-12-2026). Solo agrega columnas vacías.
ALTER TABLE "meeting_recordings"
  ADD COLUMN "repartirAt" TIMESTAMP(3),
  ADD COLUMN "reparto" JSONB,
  ADD COLUMN "aprobadaPorId" INTEGER;
