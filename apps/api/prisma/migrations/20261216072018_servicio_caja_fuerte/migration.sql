-- AlterTable
ALTER TABLE "servicio_clientes" ADD COLUMN     "bovedaCorreo" VARCHAR(200),
ADD COLUMN     "bovedaHash" TEXT,
ADD COLUMN     "bovedaResetHash" VARCHAR(80),
ADD COLUMN     "bovedaResetVence" TIMESTAMP(3),
ADD COLUMN     "portalActivo" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "servicio_sucursales" ADD COLUMN     "portalActivo" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "servicio_secretos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "sucursalId" INTEGER,
    "tipo" VARCHAR(10) NOT NULL,
    "etiqueta" VARCHAR(120) NOT NULL,
    "usuario" VARCHAR(200),
    "ref" VARCHAR(40) NOT NULL,
    "cifrado" TEXT NOT NULL,
    "nota" VARCHAR(400),
    "cambiadoPor" VARCHAR(10) NOT NULL,
    "cambiadoPorNombre" VARCHAR(160),
    "cambiadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "servicio_secretos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicio_boveda_eventos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "sucursalId" INTEGER,
    "secretoId" INTEGER,
    "accion" VARCHAR(20) NOT NULL,
    "quienTipo" VARCHAR(10) NOT NULL,
    "quienId" INTEGER,
    "quienNombre" VARCHAR(160) NOT NULL,
    "detalle" VARCHAR(400),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "servicio_boveda_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "servicio_secretos_ref_key" ON "servicio_secretos"("ref");

-- CreateIndex
CREATE INDEX "servicio_secretos_clienteId_sucursalId_idx" ON "servicio_secretos"("clienteId", "sucursalId");

-- CreateIndex
CREATE INDEX "servicio_secretos_companyId_idx" ON "servicio_secretos"("companyId");

-- CreateIndex
CREATE INDEX "servicio_boveda_eventos_clienteId_createdAt_idx" ON "servicio_boveda_eventos"("clienteId", "createdAt");

-- AddForeignKey
ALTER TABLE "servicio_secretos" ADD CONSTRAINT "servicio_secretos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "servicio_clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_secretos" ADD CONSTRAINT "servicio_secretos_sucursalId_fkey" FOREIGN KEY ("sucursalId") REFERENCES "servicio_sucursales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "servicio_boveda_eventos" ADD CONSTRAINT "servicio_boveda_eventos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "servicio_clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

