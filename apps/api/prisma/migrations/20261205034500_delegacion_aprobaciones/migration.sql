-- «Cuando no esté» (pedido de Adam, dirección v2, 04-12-2026): delegación de aprobaciones del flujo entre dos días.
--
-- SOLO AGREGA: una tabla nueva y vacía, y dos columnas NULL en `workflow_approvals` (quién decidió «en nombre de» y por
-- qué delegación). Ningún DROP, UPDATE ni DELETE, ninguna llave foránea; las filas viejas quedan con NULL y siguen
-- leyéndose igual. Idempotente (IF NOT EXISTS).
-- Para deshacerla: ALTER TABLE "workflow_approvals" DROP COLUMN "delegacionId", DROP COLUMN "enNombreDeId";
--                  DROP TABLE "delegaciones_aprobacion";

ALTER TABLE "workflow_approvals" ADD COLUMN IF NOT EXISTS "delegacionId" INTEGER;
ALTER TABLE "workflow_approvals" ADD COLUMN IF NOT EXISTS "enNombreDeId" INTEGER;

CREATE TABLE IF NOT EXISTS "delegaciones_aprobacion" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "delegadorId" INTEGER NOT NULL,
    "delegadoId" INTEGER NOT NULL,
    "desde" DATE NOT NULL,
    "hasta" DATE NOT NULL,
    "motivo" VARCHAR(300) NOT NULL,
    "canceladaAt" TIMESTAMP(3),
    "canceladaPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delegaciones_aprobacion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "delegaciones_aprobacion_companyId_delegadoId_canceladaAt_idx" ON "delegaciones_aprobacion"("companyId", "delegadoId", "canceladaAt");
CREATE INDEX IF NOT EXISTS "delegaciones_aprobacion_companyId_delegadorId_canceladaAt_idx" ON "delegaciones_aprobacion"("companyId", "delegadorId", "canceladaAt");
