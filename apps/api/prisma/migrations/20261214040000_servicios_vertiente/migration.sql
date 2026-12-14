-- CreateEnum
CREATE TYPE "ServicioTicketEstado" AS ENUM ('ABIERTO', 'ASIGNADO', 'EN_SITIO', 'RESUELTO', 'CERRADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "ServicioPrioridad" AS ENUM ('BAJA', 'NORMAL', 'ALTA', 'URGENTE');

-- CreateEnum
CREATE TYPE "ServicioMomento" AS ENUM ('ANTES', 'DESPUES');

-- AlterTable
ALTER TABLE "viaticos" ADD COLUMN     "servicioClienteId" INTEGER,
ADD COLUMN     "servicioEstanciaId" INTEGER,
ADD COLUMN     "servicioTicketId" INTEGER;

-- CreateTable
CREATE TABLE "servicio_clientes" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "razonSocial" VARCHAR(220),
    "rfc" VARCHAR(13),
    "contactoNombre" VARCHAR(160),
    "contactoCorreo" VARCHAR(200),
    "contactoTelefono" VARCHAR(40),
    "encargadoId" INTEGER,
    "prefijo" VARCHAR(8) NOT NULL,
    "ultimoFolio" INTEGER NOT NULL DEFAULT 0,
    "portalCorreo" VARCHAR(200),
    "portalHash" TEXT,
    "portalUltimoAcceso" TIMESTAMP(3),
    "archivadoEn" TIMESTAMP(3),
    "archivadoPorId" INTEGER,
    "creadoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "servicio_clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_sucursales" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "clave" VARCHAR(40),
    "nombre" VARCHAR(160) NOT NULL,
    "direccion" VARCHAR(260),
    "ciudad" VARCHAR(120),
    "estado" VARCHAR(80),
    "latitud" DECIMAL(10,7),
    "longitud" DECIMAL(10,7),
    "contactoNombre" VARCHAR(160),
    "contactoTelefono" VARCHAR(40),
    "portalCorreo" VARCHAR(200),
    "portalHash" TEXT,
    "portalUltimoAcceso" TIMESTAMP(3),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "servicio_sucursales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_tickets" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "sucursalId" INTEGER,
    "folio" INTEGER NOT NULL,
    "folioTexto" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "descripcion" TEXT,
    "categoria" VARCHAR(20) NOT NULL DEFAULT 'OTRO',
    "prioridad" "ServicioPrioridad" NOT NULL DEFAULT 'NORMAL',
    "estado" "ServicioTicketEstado" NOT NULL DEFAULT 'ABIERTO',
    "origen" VARCHAR(20) NOT NULL DEFAULT 'INTERNO',
    "levantadoPorId" INTEGER,
    "levantadoPorNombre" VARCHAR(160),
    "atiendeId" INTEGER,
    "asignadoEn" TIMESTAMP(3),
    "resueltoEn" TIMESTAMP(3),
    "resolucion" TEXT,
    "cerradoEn" TIMESTAMP(3),
    "calificacion" INTEGER,
    "comentarioCliente" VARCHAR(600),
    "canceladoMotivo" VARCHAR(400),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "servicio_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_visitas" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "ticketId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "entradaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entradaLat" DECIMAL(10,7),
    "entradaLng" DECIMAL(10,7),
    "salidaEn" TIMESTAMP(3),
    "salidaLat" DECIMAL(10,7),
    "salidaLng" DECIMAL(10,7),
    "nota" VARCHAR(600),

    CONSTRAINT "servicio_visitas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_evidencias" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "ticketId" INTEGER NOT NULL,
    "visitaId" INTEGER,
    "momento" "ServicioMomento" NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "nota" VARCHAR(400),
    "subidoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servicio_evidencias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_ticket_eventos" (
    "id" SERIAL NOT NULL,
    "ticketId" INTEGER NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "detalle" VARCHAR(600),
    "autorId" INTEGER,
    "autorNombre" VARCHAR(160),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servicio_ticket_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_estancias" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "ciudad" VARCHAR(120),
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "periodicidad" VARCHAR(10) NOT NULL DEFAULT 'DIARIO',
    "montoPorPeriodo" DECIMAL(10,2) NOT NULL,
    "personasIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "creadoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servicio_estancias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "servicio_clientes_companyId_archivadoEn_idx" ON "servicio_clientes"("companyId", "archivadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "servicio_clientes_companyId_prefijo_key" ON "servicio_clientes"("companyId", "prefijo");

-- CreateIndex
CREATE UNIQUE INDEX "servicio_clientes_companyId_portalCorreo_key" ON "servicio_clientes"("companyId", "portalCorreo");

-- CreateIndex
CREATE INDEX "servicio_sucursales_companyId_idx" ON "servicio_sucursales"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "servicio_sucursales_clienteId_clave_key" ON "servicio_sucursales"("clienteId", "clave");

-- CreateIndex
CREATE UNIQUE INDEX "servicio_sucursales_companyId_portalCorreo_key" ON "servicio_sucursales"("companyId", "portalCorreo");

-- CreateIndex
CREATE INDEX "servicio_tickets_companyId_estado_idx" ON "servicio_tickets"("companyId", "estado");

-- CreateIndex
CREATE INDEX "servicio_tickets_atiendeId_estado_idx" ON "servicio_tickets"("atiendeId", "estado");

-- CreateIndex
CREATE INDEX "servicio_tickets_sucursalId_idx" ON "servicio_tickets"("sucursalId");

-- CreateIndex
CREATE UNIQUE INDEX "servicio_tickets_clienteId_folio_key" ON "servicio_tickets"("clienteId", "folio");

-- CreateIndex
CREATE INDEX "servicio_visitas_ticketId_idx" ON "servicio_visitas"("ticketId");

-- CreateIndex
CREATE INDEX "servicio_visitas_usuarioId_salidaEn_idx" ON "servicio_visitas"("usuarioId", "salidaEn");

-- CreateIndex
CREATE INDEX "servicio_evidencias_ticketId_momento_idx" ON "servicio_evidencias"("ticketId", "momento");

-- CreateIndex
CREATE INDEX "servicio_ticket_eventos_ticketId_createdAt_idx" ON "servicio_ticket_eventos"("ticketId", "createdAt");

-- CreateIndex
CREATE INDEX "servicio_estancias_clienteId_desde_idx" ON "servicio_estancias"("clienteId", "desde");

-- CreateIndex
CREATE INDEX "viaticos_servicioClienteId_idx" ON "viaticos"("servicioClienteId");

-- AddForeignKey
ALTER TABLE "viaticos" ADD CONSTRAINT "viaticos_servicioClienteId_fkey" FOREIGN KEY ("servicioClienteId") REFERENCES "servicio_clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "viaticos" ADD CONSTRAINT "viaticos_servicioTicketId_fkey" FOREIGN KEY ("servicioTicketId") REFERENCES "servicio_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "viaticos" ADD CONSTRAINT "viaticos_servicioEstanciaId_fkey" FOREIGN KEY ("servicioEstanciaId") REFERENCES "servicio_estancias"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_servicioClienteId_fkey" FOREIGN KEY ("servicioClienteId") REFERENCES "servicio_clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_servicioClienteId_fkey" FOREIGN KEY ("servicioClienteId") REFERENCES "servicio_clientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_servicioTicketId_fkey" FOREIGN KEY ("servicioTicketId") REFERENCES "servicio_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_sucursales" ADD CONSTRAINT "servicio_sucursales_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "servicio_clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_tickets" ADD CONSTRAINT "servicio_tickets_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "servicio_clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_tickets" ADD CONSTRAINT "servicio_tickets_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "servicio_sucursales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_visitas" ADD CONSTRAINT "servicio_visitas_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "servicio_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_evidencias" ADD CONSTRAINT "servicio_evidencias_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "servicio_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_ticket_eventos" ADD CONSTRAINT "servicio_ticket_eventos_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "servicio_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_estancias" ADD CONSTRAINT "servicio_estancias_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "servicio_clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

