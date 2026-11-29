-- Nexara Piloto, bloque A: tres tablas propias. Visto bueno de Adam el 29-11-2026.
--
-- SOLO AGREGA. Tres tablas nuevas y vacías: ningún ALTER a una tabla existente, ningún DROP, RENAME, UPDATE, INSERT ni
-- DELETE, ninguna llave foránea (no toca ni bloquea `company_profile` ni `"User"`). Idempotente (IF NOT EXISTS en
-- todo): correrla dos veces no hace nada la segunda. Los nombres de índices y de llaves son los que genera Prisma.
-- Probada en un Postgres desechable con las 273 migraciones anteriores. Para deshacerla: `deshacer.sql` del lote
-- (C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/), que primero devuelve el historial.
--
-- Ningún código las usa todavía: cada una se enciende con su interruptor (`piloto.historial_tabla`,
-- `piloto.vigilante_hallazgos`, `piloto.reglas_conteos`), que nace apagado. Ver docs/PILOTO.md.

-- 1) Historial de cada registro (sustituye a las filas `EXP` de `audit_logs`, que se purgan a los 90 días).
CREATE TABLE IF NOT EXISTS "historial_registros" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "registroId" INTEGER NOT NULL,
    "clase" VARCHAR(12) NOT NULL,
    "origen" VARCHAR(10) NOT NULL,
    "autorId" INTEGER,
    "campos" JSONB,
    "nota" VARCHAR(500),
    "motor" VARCHAR(80),
    "revierteId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_registros_pkey" PRIMARY KEY ("id")
);

-- «El historial de este registro, lo más nuevo primero» (y «¿esta misma nota hace menos de 30 s?»).
CREATE INDEX IF NOT EXISTS "historial_registros_companyId_tipo_registroId_createdAt_idx"
    ON "historial_registros"("companyId", "tipo", "registroId", "createdAt");

-- 2) Hallazgos del vigilante de reglas: un renglón por regla y registro roto.
CREATE TABLE IF NOT EXISTS "piloto_hallazgos" (
    "id" SERIAL NOT NULL,
    "reglaId" VARCHAR(12) NOT NULL,
    "registroId" INTEGER NOT NULL,
    "tipo" VARCHAR(40),
    "companyId" INTEGER,
    "estado" VARCHAR(10) NOT NULL DEFAULT 'abierto',
    "primeraVezAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimaVezAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "veces" INTEGER NOT NULL DEFAULT 1,
    "resueltoAt" TIMESTAMP(3),
    "reaperturas" INTEGER NOT NULL DEFAULT 0,
    "descartadoPorId" INTEGER,
    "descartadoAt" TIMESTAMP(3),
    "nota" VARCHAR(300),

    CONSTRAINT "piloto_hallazgos_pkey" PRIMARY KEY ("id")
);

-- Un solo renglón por regla y registro: lo que usa el `INSERT … ON CONFLICT` del vigilante.
CREATE UNIQUE INDEX IF NOT EXISTS "piloto_hallazgos_reglaId_registroId_key"
    ON "piloto_hallazgos"("reglaId", "registroId");

-- «Lo abierto de cada regla» (la bandeja y el resumen).
CREATE INDEX IF NOT EXISTS "piloto_hallazgos_estado_reglaId_idx"
    ON "piloto_hallazgos"("estado", "reglaId");

-- 3) Conteos del modo aprendizaje de las reglas nuevas (hoy en memoria, se pierden en cada despliegue).
CREATE TABLE IF NOT EXISTS "regla_nueva_conteos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "clave" VARCHAR(60) NOT NULL,
    "dia" DATE NOT NULL,
    "evaluadas" INTEGER NOT NULL DEFAULT 0,
    "choques" INTEGER NOT NULL DEFAULT 0,
    "aplicadas" INTEGER NOT NULL DEFAULT 0,
    "actualizadoAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "regla_nueva_conteos_pkey" PRIMARY KEY ("id")
);

-- Un renglón por empresa, regla y día: lo que usa el `INSERT … ON CONFLICT` que suma.
CREATE UNIQUE INDEX IF NOT EXISTS "regla_nueva_conteos_companyId_clave_dia_key"
    ON "regla_nueva_conteos"("companyId", "clave", "dia");
