-- Herramientas con propósito (Adam, 14-12-2026: «pide con propósito (proyecto, servicio)»).
-- Los mismos tres destinos que viáticos y vehículos: PROYECTO | SERVICIO | OPERATIVO.
-- Solo agrega columnas que pueden ir vacías: las solicitudes viejas quedan como están. Nada se borra.

-- AlterTable
ALTER TABLE "tool_requests" ADD COLUMN     "destino" VARCHAR(12),
ADD COLUMN     "proyectoId" INTEGER,
ADD COLUMN     "servicioClienteId" INTEGER;

-- CreateIndex
CREATE INDEX "tool_requests_proyectoId_idx" ON "tool_requests"("proyectoId");
CREATE INDEX "tool_requests_servicioClienteId_idx" ON "tool_requests"("servicioClienteId");

-- AddForeignKey
ALTER TABLE "tool_requests" ADD CONSTRAINT "tool_requests_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tool_requests" ADD CONSTRAINT "tool_requests_servicioClienteId_fkey" FOREIGN KEY ("servicioClienteId") REFERENCES "servicio_clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
