-- 10.2 (Adam, 13-12-2026): cada reunión dice de qué es: un proyecto, un cliente de servicio o un cliente final.
-- Solo agrega columnas que aceptan nulo: las reuniones de hoy quedan como «interna». Sin borrar nada.
ALTER TABLE "operational_meetings" ADD COLUMN "projectId" INTEGER;
ALTER TABLE "operational_meetings" ADD COLUMN "clientId" INTEGER;
ALTER TABLE "operational_meetings" ADD COLUMN "clienteFinalId" INTEGER;

CREATE INDEX "operational_meetings_projectId_idx" ON "operational_meetings"("projectId");
CREATE INDEX "operational_meetings_clientId_idx" ON "operational_meetings"("clientId");
CREATE INDEX "operational_meetings_clienteFinalId_idx" ON "operational_meetings"("clienteFinalId");

ALTER TABLE "operational_meetings" ADD CONSTRAINT "operational_meetings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "operational_meetings" ADD CONSTRAINT "operational_meetings_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "service_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "operational_meetings" ADD CONSTRAINT "operational_meetings_clienteFinalId_fkey" FOREIGN KEY ("clienteFinalId") REFERENCES "clientes_finales"("id") ON DELETE SET NULL ON UPDATE CASCADE;
