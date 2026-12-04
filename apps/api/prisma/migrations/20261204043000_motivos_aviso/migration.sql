-- Motivos de los avisos insistentes (pedido de Adam del 03-12-2026: presionar a quien está en horario sin entrada o
-- sin actividad hasta que registre un motivo válido).
--
-- SOLO AGREGA una tabla nueva y vacía: ningún ALTER a una tabla existente, ningún DROP, UPDATE ni DELETE, ninguna
-- llave foránea. Idempotente (IF NOT EXISTS). Para deshacerla: DROP TABLE "motivos_aviso";

CREATE TABLE IF NOT EXISTS "motivos_aviso" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "aviso" VARCHAR(20) NOT NULL,
    "categoria" VARCHAR(40) NOT NULL,
    "detalle" VARCHAR(500) NOT NULL,
    "autorizoId" INTEGER,
    "hasta" TIMESTAMP(3),
    "estado" VARCHAR(12) NOT NULL DEFAULT 'pendiente',
    "decididoPorId" INTEGER,
    "decididoAt" TIMESTAMP(3),
    "nota" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "motivos_aviso_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "motivos_aviso_userId_fecha_idx" ON "motivos_aviso"("userId", "fecha");
CREATE INDEX IF NOT EXISTS "motivos_aviso_companyId_estado_fecha_idx" ON "motivos_aviso"("companyId", "estado", "fecha");
