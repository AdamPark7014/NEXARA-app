-- «Corregir» (24-12-2026): lo que alguien pide arreglar cuando ya no lo puede deshacer solo.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CORRECCION_SOLICITADA';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CORRECCION_RESUELTA';

CREATE TABLE IF NOT EXISTS "solicitudes_correccion" (
  "id" SERIAL NOT NULL,
  "companyId" INTEGER NOT NULL,
  "personaId" INTEGER NOT NULL,
  "modulo" VARCHAR(20) NOT NULL,
  "registro" VARCHAR(40) NOT NULL,
  "clave" VARCHAR(60) NOT NULL,
  "titulo" VARCHAR(200) NOT NULL,
  "datos" JSONB,
  "motivo" VARCHAR(400) NOT NULL,
  "decidenIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
  "estado" VARCHAR(12) NOT NULL DEFAULT 'PENDIENTE',
  "venceAt" TIMESTAMP(3),
  "decididoPorId" INTEGER,
  "decididoAt" TIMESTAMP(3),
  "respuesta" VARCHAR(400),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "solicitudes_correccion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "solicitudes_correccion_companyId_estado_createdAt_idx" ON "solicitudes_correccion"("companyId", "estado", "createdAt");
CREATE INDEX IF NOT EXISTS "solicitudes_correccion_personaId_modulo_registro_idx" ON "solicitudes_correccion"("personaId", "modulo", "registro");
-- Una sola petición viva por cosa: un doble toque no la duplica.
CREATE UNIQUE INDEX IF NOT EXISTS "solicitudes_correccion_viva_key" ON "solicitudes_correccion"("personaId", "modulo", "registro", "clave") WHERE "estado" = 'PENDIENTE';
