-- Material de almacén: se pide y se aprueba, o se asigna ya apartado (Adam, 25-12-2026). Aditiva.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MATERIAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MATERIAL_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MATERIAL_REJECTED';

CREATE TABLE "material_solicitudes" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "estatus" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    "activityId" INTEGER,
    "destino" VARCHAR(12),
    "proyectoId" INTEGER,
    "servicioClienteId" INTEGER,
    "paraCuando" TIMESTAMP(3),
    "nota" TEXT,
    "asignadoPorId" INTEGER,
    "decididoPorId" INTEGER,
    "decididoAt" TIMESTAMP(3),
    "motivoRechazo" TEXT,
    "entregadoPorId" INTEGER,
    "entregadoAt" TIMESTAMP(3),
    "entregaFotos" JSONB,
    "comprobacionFotos" JSONB,
    "comprobacionNota" TEXT,
    "comprobadoAt" TIMESTAMP(3),
    "cerradoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

CONSTRAINT "material_solicitudes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "material_solicitud_items" (
    "id" SERIAL NOT NULL,
    "solicitudId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "pedida" DECIMAL(14,4) NOT NULL,
    "apartada" DECIMAL(14,4),
    "usada" DECIMAL(14,4),
    "devuelta" DECIMAL(14,4),
    "warehouseId" INTEGER,
    "reservaId" INTEGER,
    "salidaId" INTEGER,
    "devolucionId" INTEGER,

CONSTRAINT "material_solicitud_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "material_solicitudes_companyId_estatus_idx" ON "material_solicitudes"("companyId", "estatus");

CREATE INDEX "material_solicitudes_usuarioId_estatus_idx" ON "material_solicitudes"("usuarioId", "estatus");

CREATE INDEX "material_solicitudes_activityId_idx" ON "material_solicitudes"("activityId");

CREATE INDEX "material_solicitud_items_productId_idx" ON "material_solicitud_items"("productId");

CREATE UNIQUE INDEX "material_solicitud_items_solicitudId_productId_key" ON "material_solicitud_items"("solicitudId", "productId");

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_asignadoPorId_fkey" FOREIGN KEY ("asignadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_decididoPorId_fkey" FOREIGN KEY ("decididoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_entregadoPorId_fkey" FOREIGN KEY ("entregadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_solicitudes" ADD CONSTRAINT "material_solicitudes_servicioClienteId_fkey" FOREIGN KEY ("servicioClienteId") REFERENCES "servicio_clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_solicitud_items" ADD CONSTRAINT "material_solicitud_items_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "material_solicitudes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "material_solicitud_items" ADD CONSTRAINT "material_solicitud_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
