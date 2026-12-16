-- Traslados con ruta (Adam, 16-12-2026): la ruta que se enseñó al salir, su pasaje, el desvío y la
-- solicitud de viáticos que nace del pasaje. Solo agrega columnas; no toca ni rellena datos existentes.
ALTER TABLE "activity_trayectos"
  ADD COLUMN "rutaPolilinea" TEXT,
  ADD COLUMN "rutaPasos" JSONB,
  ADD COLUMN "rutaKm" DECIMAL(7,1),
  ADD COLUMN "pasaje" DECIMAL(10,2),
  ADD COLUMN "pasajeFuente" VARCHAR(12),
  ADD COLUMN "pasajeAbordajes" INTEGER,
  ADD COLUMN "desvioSeguidos" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "desvioAvisos" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "desvioAvisoAt" TIMESTAMP(3),
  ADD COLUMN "desvioMaxM" INTEGER,
  ADD COLUMN "desvioRevisadoAt" TIMESTAMP(3),
  ADD COLUMN "viaticoId" INTEGER;
