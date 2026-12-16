-- Llamadas y videollamadas dentro de la plataforma (Adam, 16-12-2026). Solo agrega tablas y columnas con valor por
-- omisión; no toca ni rellena datos existentes.
ALTER TABLE "servicio_clientes" ADD COLUMN "cuentaClave" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "operational_meetings"
  ADD COLUMN "videollamada" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "salaCodigo" VARCHAR(12);
CREATE UNIQUE INDEX "operational_meetings_salaCodigo_key" ON "operational_meetings"("salaCodigo");

CREATE TABLE "llamadas" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "sala" VARCHAR(48) NOT NULL,
    "origen" VARCHAR(12) NOT NULL,
    "carril" VARCHAR(12),
    "estado" VARCHAR(12) NOT NULL DEFAULT 'SONANDO',
    "video" BOOLEAN NOT NULL DEFAULT false,
    "iniciadaPorId" INTEGER,
    "servicioClienteId" INTEGER,
    "servicioSucursalId" INTEGER,
    "ticketFolio" VARCHAR(20),
    "motivo" VARCHAR(200),
    "recepcion" JSONB NOT NULL DEFAULT '[]',
    "tanda" INTEGER NOT NULL DEFAULT 0,
    "sonandoDesde" TIMESTAMP(3),
    "contestadaAt" TIMESTAMP(3),
    "terminadaAt" TIMESTAMP(3),
    "meetingId" INTEGER,
    "usdIa" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "llamadas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "llamadas_sala_key" ON "llamadas"("sala");
CREATE UNIQUE INDEX "llamadas_meetingId_key" ON "llamadas"("meetingId");
CREATE INDEX "llamadas_companyId_createdAt_idx" ON "llamadas"("companyId", "createdAt");
CREATE INDEX "llamadas_companyId_estado_idx" ON "llamadas"("companyId", "estado");
ALTER TABLE "llamadas" ADD CONSTRAINT "llamadas_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "operational_meetings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "llamada_participantes" (
    "id" SERIAL NOT NULL,
    "llamadaId" INTEGER NOT NULL,
    "userId" INTEGER,
    "nombre" VARCHAR(120),
    "empresa" VARCHAR(120),
    "rol" VARCHAR(10) NOT NULL,
    "estado" VARCHAR(12) NOT NULL,
    "invitadoPorId" INTEGER,
    "pasaDeId" INTEGER,
    "nota" VARCHAR(300),
    "entroAt" TIMESTAMP(3),
    "salioAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "llamada_participantes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "llamada_participantes_llamadaId_idx" ON "llamada_participantes"("llamadaId");
CREATE INDEX "llamada_participantes_userId_estado_idx" ON "llamada_participantes"("userId", "estado");
ALTER TABLE "llamada_participantes" ADD CONSTRAINT "llamada_participantes_llamadaId_fkey" FOREIGN KEY ("llamadaId") REFERENCES "llamadas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
