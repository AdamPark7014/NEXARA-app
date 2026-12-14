-- Operativo (clientes finales) y Documentos; cotizaciones con destino (Adam, 13-12-2026: «Cotizaciones solo borradores»).
-- Solo agrega tablas y columnas que pueden ir vacías. Nada se borra.

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "clienteFinalId" INTEGER;

-- AlterTable
ALTER TABLE "cotizaciones" ADD COLUMN     "clienteFinalId" INTEGER,
ADD COLUMN     "destino" VARCHAR(12),
ADD COLUMN     "destinoAt" TIMESTAMP(3),
ADD COLUMN     "destinoPorId" INTEGER,
ADD COLUMN     "proyectoId" INTEGER,
ADD COLUMN     "servicioClienteId" INTEGER;

-- CreateTable
CREATE TABLE "clientes_finales" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "contacto" VARCHAR(160),
    "telefono" VARCHAR(40),
    "correo" VARCHAR(200),
    "rfc" VARCHAR(20),
    "notas" TEXT,
    "origenSalesClientId" INTEGER,
    "createdById" INTEGER,
    "archivadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clientes_finales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "folio" VARCHAR(30) NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(220) NOT NULL,
    "destinatario" VARCHAR(200),
    "atencion" VARCHAR(180),
    "cuerpo" TEXT NOT NULL,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'BORRADOR',
    "destino" VARCHAR(12) NOT NULL DEFAULT 'INTERNO',
    "proyectoId" INTEGER,
    "servicioClienteId" INTEGER,
    "servicioTicketId" INTEGER,
    "clienteFinalId" INTEGER,
    "createdById" INTEGER NOT NULL,
    "emitidoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "documentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clientes_finales_companyId_archivadoAt_idx" ON "clientes_finales"("companyId", "archivadoAt");

-- CreateIndex
CREATE INDEX "documentos_companyId_destino_idx" ON "documentos"("companyId", "destino");

-- CreateIndex
CREATE INDEX "documentos_proyectoId_idx" ON "documentos"("proyectoId");

-- CreateIndex
CREATE INDEX "documentos_servicioClienteId_idx" ON "documentos"("servicioClienteId");

-- CreateIndex
CREATE INDEX "documentos_clienteFinalId_idx" ON "documentos"("clienteFinalId");

-- CreateIndex
CREATE UNIQUE INDEX "documentos_companyId_folio_key" ON "documentos"("companyId", "folio");

-- CreateIndex
CREATE INDEX "Activity_clienteFinalId_idx" ON "Activity"("clienteFinalId");

-- CreateIndex
CREATE INDEX "cotizaciones_companyId_destino_idx" ON "cotizaciones"("companyId", "destino");

-- CreateIndex
CREATE INDEX "cotizaciones_proyectoId_idx" ON "cotizaciones"("proyectoId");

-- CreateIndex
CREATE INDEX "cotizaciones_servicioClienteId_idx" ON "cotizaciones"("servicioClienteId");

-- CreateIndex
CREATE INDEX "cotizaciones_clienteFinalId_idx" ON "cotizaciones"("clienteFinalId");

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_clienteFinalId_fkey" FOREIGN KEY ("clienteFinalId") REFERENCES "clientes_finales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cotizaciones" ADD CONSTRAINT "cotizaciones_clienteFinalId_fkey" FOREIGN KEY ("clienteFinalId") REFERENCES "clientes_finales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_clienteFinalId_fkey" FOREIGN KEY ("clienteFinalId") REFERENCES "clientes_finales"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Las cotizaciones de las que ya nació un proyecto salen de la lista de borradores: se ligan a ese proyecto.
-- Si varios proyectos apuntan a la misma cotización, se toma el más antiguo. Repetidos y demás los decide el paquete J.
UPDATE "cotizaciones" c
SET "destino" = 'PROYECTO', "proyectoId" = p."id", "destinoAt" = COALESCE(c."aceptadaAt", c."updatedAt")
FROM (
  SELECT DISTINCT ON ("cotizacionId") "id", "cotizacionId"
  FROM "operational_projects"
  WHERE "cotizacionId" IS NOT NULL AND "deletedAt" IS NULL
  ORDER BY "cotizacionId", "id"
) p
WHERE p."cotizacionId" = c."id" AND c."destino" IS NULL;
