-- Planeación del proyecto por horas (Adam, 13-12-2026): foráneo o local, turno, jornada pactada y las
-- cantidades con las que se calcula el plan. Solo agrega columnas con valor por omisión; no toca filas.
ALTER TABLE "operational_projects" ADD COLUMN IF NOT EXISTS "foraneo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "operational_projects" ADD COLUMN IF NOT EXISTS "turno" VARCHAR(10) NOT NULL DEFAULT 'DIA';
ALTER TABLE "operational_projects" ADD COLUMN IF NOT EXISTS "horasPorDia" INTEGER NOT NULL DEFAULT 8;
ALTER TABLE "operational_projects" ADD COLUMN IF NOT EXISTS "planeacion" JSONB;
