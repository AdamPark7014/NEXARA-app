-- Archivo de lo vencido (Adam, 18-12-2026): «todo lo que pase de su fecha quede archivado… se pueden reactivar…
-- que quede un archivo y que los puedas ver». Solo columnas que aceptan vacío; nada se borra.
ALTER TABLE "cotizaciones" ADD COLUMN "archivadaAt" TIMESTAMP(3);
ALTER TABLE "cotizaciones" ADD COLUMN "archivadaMotivo" VARCHAR(20);
CREATE INDEX "cotizaciones_companyId_archivadaAt_idx" ON "cotizaciones"("companyId", "archivadaAt");

ALTER TABLE "operational_projects" ADD COLUMN "archivadoAt" TIMESTAMP(3);
ALTER TABLE "operational_projects" ADD COLUMN "archivadoMotivo" VARCHAR(20);
