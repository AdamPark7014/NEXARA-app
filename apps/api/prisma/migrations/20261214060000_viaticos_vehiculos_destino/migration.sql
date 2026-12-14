-- Viáticos y vehículos por destino (Adam, 13-12-2026: «separado proyecto, servicio u operativo»).
-- Solo agrega columnas que pueden ir vacías y vuelve opcional la actividad del préstamo. Nada se borra.

-- AlterTable
ALTER TABLE "viaticos" ADD COLUMN     "destino" VARCHAR(12),
ADD COLUMN     "proyectoId" INTEGER,
ADD COLUMN     "foraneo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "comprobantePagoUrl" VARCHAR(500),
ADD COLUMN     "pagadoAt" TIMESTAMP(3),
ADD COLUMN     "pagadoPorId" INTEGER;

-- AlterTable
ALTER TABLE "VehicleControl" ALTER COLUMN "actividadId" DROP NOT NULL,
ADD COLUMN     "destino" VARCHAR(12),
ADD COLUMN     "proyectoId" INTEGER,
ADD COLUMN     "servicioClienteId" INTEGER,
ADD COLUMN     "servicioTicketId" INTEGER,
ADD COLUMN     "kmRecorridos" INTEGER,
ADD COLUMN     "costoUso" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "vehiculo_cargas" ADD COLUMN     "evidenciaTipo" VARCHAR(10),
ADD COLUMN     "controlId" INTEGER;

-- CreateIndex
CREATE INDEX "viaticos_destino_estatus_idx" ON "viaticos"("destino", "estatus");
CREATE INDEX "viaticos_proyectoId_idx" ON "viaticos"("proyectoId");
CREATE INDEX "VehicleControl_proyectoId_idx" ON "VehicleControl"("proyectoId");
CREATE INDEX "VehicleControl_vehicleId_entregaEstatus_idx" ON "VehicleControl"("vehicleId", "entregaEstatus");
CREATE INDEX "vehiculo_cargas_controlId_idx" ON "vehiculo_cargas"("controlId");

-- AddForeignKey
ALTER TABLE "viaticos" ADD CONSTRAINT "viaticos_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VehicleControl" ADD CONSTRAINT "VehicleControl_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "vehiculo_cargas" ADD CONSTRAINT "vehiculo_cargas_controlId_fkey" FOREIGN KEY ("controlId") REFERENCES "VehicleControl"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Préstamo para un servicio: liga al cliente y al ticket de Servicios (20261214040000).
ALTER TABLE "VehicleControl" ADD CONSTRAINT "VehicleControl_servicioClienteId_fkey" FOREIGN KEY ("servicioClienteId") REFERENCES "servicio_clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VehicleControl" ADD CONSTRAINT "VehicleControl_servicioTicketId_fkey" FOREIGN KEY ("servicioTicketId") REFERENCES "servicio_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
