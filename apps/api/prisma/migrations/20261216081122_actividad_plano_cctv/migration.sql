-- Puntos 3.16 y 8.6: armar un plano cuenta como actividad. La actividad guarda de qué diseño de cámaras
-- sale, igual que ya guarda su cotización. Aditiva: una columna que puede ir vacía y su índice.
ALTER TABLE "Activity" ADD COLUMN "cctvDisenoId" INTEGER;

CREATE INDEX "Activity_cctvDisenoId_idx" ON "Activity"("cctvDisenoId");
