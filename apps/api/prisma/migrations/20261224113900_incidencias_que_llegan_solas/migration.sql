-- Incidencias que llegan solas y «Qué procede» (24-12-2026). Solo agrega; nada se quita.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INCIDENCIA_VERSION_PEDIDA';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INCIDENCIA_VERSION_RECIBIDA';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INCIDENCIA_RESUELTA';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INCIDENCIAS_POR_DECIDIR';

ALTER TABLE "incidencias_personal"
  ADD COLUMN "origen" VARCHAR(12) NOT NULL DEFAULT 'RH',
  ADD COLUMN "asunto" VARCHAR(20),
  ADD COLUMN "clave" VARCHAR(80),
  ADD COLUMN "referenciaId" INTEGER,
  ADD COLUMN "decision" VARCHAR(20),
  ADD COLUMN "decisionNota" VARCHAR(500),
  ADD COLUMN "decididaPorId" INTEGER,
  ADD COLUMN "decididaAt" TIMESTAMP(3),
  ADD COLUMN "medidaId" INTEGER,
  ADD COLUMN "montoPropuesto" DECIMAL(12,2),
  ADD COLUMN "causaDescuento" VARCHAR(20),
  ADD COLUMN "direccion" VARCHAR(12),
  ADD COLUMN "direccionPorId" INTEGER,
  ADD COLUMN "direccionAt" TIMESTAMP(3),
  ADD COLUMN "versionPedidaAt" TIMESTAMP(3),
  ADD COLUMN "version" TEXT,
  ADD COLUMN "versionAt" TIMESTAMP(3);

-- Las que ya estaban capturadas no se vuelven a decidir.
UPDATE "incidencias_personal"
SET "decision" = CASE WHEN "estado" = 'CANCELADA' THEN 'SIN_EFECTO' ELSE 'SOLO_REGISTRO' END,
    "decididaPorId" = "creadoPorId", "decididaAt" = "createdAt";

-- Las que llegan solas no las capturó nadie.
ALTER TABLE "incidencias_personal" ALTER COLUMN "creadoPorId" DROP NOT NULL;
ALTER TABLE "incidencias_personal" DROP CONSTRAINT "incidencias_personal_creadoPorId_fkey";
ALTER TABLE "incidencias_personal" ADD CONSTRAINT "incidencias_personal_creadoPorId_fkey"
  FOREIGN KEY ("creadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "incidencias_personal_companyId_clave_key" ON "incidencias_personal"("companyId", "clave");
CREATE INDEX "incidencias_personal_companyId_fecha_idx" ON "incidencias_personal"("companyId", "fecha");
